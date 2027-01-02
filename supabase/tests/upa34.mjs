// Desde la raíz, dependencias de prueba aisladas del proyecto Expo:
// npm install --prefix supabase/tests --no-save --no-package-lock --ignore-scripts @electric-sql/pglite@0.6.4
// node supabase/tests/upa34.mjs
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
// Sin conexión a Supabase. Se simulan solo las tablas y funciones previas a
// 0052; `registrar_reunion_ministerio` es la real, extraída de 0036.
const db = new PGlite({ extensions: { pg_trgm } });
const leer = f => fs.readFileSync('supabase/migrations/' + f, 'utf8').replaceAll('\r\n', '\n');
try {
    await db.exec(`
create extension pg_trgm;
create role authenticated; create role anon;
create schema auth; grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create type sexo as enum ('M','F'); create type modalidad as enum ('presencial','virtual','ambos'); create type rol_app as enum ('pendiente','miembro','obrero','admin');
create table ministerios(id uuid primary key,nombre text, activo bool default true);
create table miembros(id uuid primary key,sexo sexo not null default 'M',nombre text,apellido text,telefono text,email text,mostrar_contacto bool default true,activo bool default true,fecha_nacimiento date);
create table profiles(id uuid primary key,miembro_id uuid,nombre_completo text,username text,rol rol_app default 'miembro');
create table ministerio_miembros(ministerio_id uuid, miembro_id uuid, activo bool default true,primary key(ministerio_id,miembro_id));
create table ministerio_lideres(ministerio_id uuid, profile_id uuid);
create table reuniones_ministerio(id uuid primary key default gen_random_uuid(),ministerio_id uuid, fecha date,tema text,notas text,modalidad_usada modalidad,registrado_por uuid,ofrenda_total numeric default 0,ofrenda_presencial numeric,ofrenda_virtual numeric,unique(ministerio_id,fecha));
create table asistencias_ministerio(id uuid default gen_random_uuid(),reunion_id uuid,miembro_id uuid,presente bool,modalidad modalidad,unique(reunion_id,miembro_id));
create table reuniones(id uuid,discipulado_id uuid,fecha date,tema text);
create table asistencias(reunion_id uuid,miembro_id uuid,presente bool);
create table participaciones(discipulado_id uuid,miembro_id uuid,activo bool);
create function es_admin() returns bool language sql as $$select right(auth.uid()::text,2)='99'$$;
create function es_obrero() returns bool language sql as $$select es_admin()$$;
create function puede_publicar_predicas() returns bool language sql as $$select false$$;
create function es_discipulador_de(uuid) returns bool language sql as $$select false$$;
create function es_lider_de_ministerio(p uuid) returns bool language sql security definer as $$select exists(select 1 from ministerio_lideres where ministerio_id=p and profile_id=auth.uid())$$;
create function es_miembro_activo() returns bool language sql as $$select auth.uid() is not null$$;
create function participo_del_ministerio(p uuid) returns bool language sql security definer as $$select exists(select 1 from ministerio_miembros mm join profiles f on f.miembro_id=mm.miembro_id where f.id=auth.uid() and mm.ministerio_id=p and mm.activo)$$;
create function miembro_tiene_cuenta(p uuid) returns bool language sql security definer as $$select exists(select 1 from profiles where miembro_id=p)$$;
alter table miembros enable row level security;
create policy miembros_admin on miembros for all using (es_admin());
alter table reuniones_ministerio enable row level security;
create policy reumin_select on reuniones_ministerio for select using (es_admin() or es_lider_de_ministerio(ministerio_id));
alter default privileges grant select,insert,update,delete on tables to authenticated;
grant select,insert,update,delete on miembros,reuniones_ministerio,asistencias_ministerio to authenticated;
`);
    const rpc = leer('0036_ofrenda_presencial_virtual.sql')
        .match(/create or replace function public\.registrar_reunion_ministerio\([\s\S]*?\$function\$;/)[0];
    await db.exec(rpc);
    const archivos = fs.readdirSync('supabase/migrations').filter(f => /^(005[2-9]|006[0-3])/.test(f)).sort();
    for (const f of archivos.filter(f => !f.startsWith('0063'))) await db.exec(leer(f));

    // 1 Junior, 9 otro ministerio sin zonas. 2/3 zonas A/B. 4 hoy, 5 hace 7 días.
    // 10 líder, 11/12 titulares de A/B, 13 reemplazo de B hoy, 18 integrante
    // sin zona, 99 admin sin asignación. 14 alumno de A, 15 de B.
    const uid = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
    const id = n => `'${uid(n)}'`;
    const sql = async (s, p) => (await db.query(s, p)).rows;
    const login = n => db.exec('set role authenticated;set test.uid=' + id(n));
    const denied = f => assert.rejects(f, e => e.code === '42501');
    await db.exec(`
insert into ministerios(id,nombre,tiene_zonas) values (${id(1)},'Junior',true),(${id(9)},'Alabanza',false);
insert into zonas(id,ministerio_id,nombre) values (${id(2)},${id(1)},'A'),(${id(3)},${id(1)},'B');
insert into reuniones_ministerio(id,ministerio_id,fecha,tema,notas) values (${id(4)},${id(1)},hoy_junior(),'Hoy','INTERNA hoy'),(${id(5)},${id(1)},hoy_junior()-7,'Antes','INTERNA vieja');
insert into miembros(id,nombre,fecha_nacimiento) values ${[10, 11, 12, 13, 18, 99].map(i => `(${id(i)},'M${i}','1990-01-01')`)},(${id(14)},'ALUMNO_A',hoy_junior()-3000),(${id(15)},'ALUMNO_B',hoy_junior()-3000);
insert into profiles(id,miembro_id,nombre_completo) select id,id,nombre from miembros where nombre like 'M%';
insert into ministerio_lideres values (${id(1)},${id(10)}),(${id(9)},${id(10)});
insert into ministerio_miembros select ${id(1)},id,true from miembros where nombre in ('M11','M12','M13','M18');
insert into zona_maestros(zona_id,ministerio_id,miembro_id,anio) values (${id(2)},${id(1)},${id(11)},ciclo_actual()),(${id(3)},${id(1)},${id(12)},ciclo_actual());
insert into zona_alumnos(ministerio_id,zona_id,miembro_id) values (${id(1)},${id(2)},${id(14)}),(${id(1)},${id(3)},${id(15)});
`);
    for (const [z, m] of [[2, 14], [3, 15]]) {
        await db.exec(`
insert into clase_zonas(reunion_id,zona_id,notas) values (${id(4)},${id(z)},'CLASE_${z}'),(${id(5)},${id(z)},'CLASE_${z}');
insert into asistencias_clase(reunion_id,zona_id,miembro_id,presente) values (${id(4)},${id(z)},${id(m)},true),(${id(5)},${id(z)},${id(m)},true);
insert into premios_zona(zona_id,ministerio_id,anio,tipo,miembro_id) values (${id(z)},${id(1)},ciclo_actual(),'mejor_alumno',${id(m)});
insert into alumno_contactos(ministerio_id,miembro_id,nombre,telefono,es_emergencia) values (${id(1)},${id(m)},'FAMILIA_${m}','11',true);
insert into alumno_cuidados(ministerio_id,miembro_id,alergias) values (${id(1)},${id(m)},'SALUD_${m}');`);
    }
    await login(10);
    await sql(`insert into zona_reemplazos(reunion_id,zona_id,ministerio_id,miembro_id) values (${[4, 3, 1, 13].map(id)})`);

    const domingos = () => sql(`select id,tema,to_jsonb(d)->>'contenido' contenido,notas,ofrenda_total from reuniones_de_zonas(${id(1)}) d order by fecha desc`);

    // Antes de 0063 el maestro recibía la nota del líder: la prueba detecta la fuga.
    await login(11);
    assert.equal((await domingos())[1].notas, 'INTERNA vieja');
    await db.exec('reset role');
    await db.exec(leer('0063_notas_internas_junior.sql'));

    // Las notas viejas quedan internas y no se copian al contenido.
    for (const [n, cuantas] of [[11, 2], [12, 2], [13, 1]]) {
        await login(n);
        const d = await domingos();
        assert.equal(d.length, cuantas);
        assert.ok(d.every(r => r.notas === null && r.contenido === null && r.ofrenda_total === null));
        assert.equal((await sql('select * from reuniones_ministerio')).length, 0);
    }
    await login(10);
    assert.deepEqual((await domingos()).map(r => [r.notas, r.contenido]), [['INTERNA hoy', null], ['INTERNA vieja', null]]);

    // El líder guarda los dos campos; cada uno llega a quien corresponde.
    const guardar = (contenido, { min = 1, reunion = 4, notas = 'INTERNA hoy' } = {}) => sql(
        `select registrar_reunion_zonas($1,hoy_junior(),'Hoy','presencial',0,$2,$3,'[]',$4,0,0) id`,
        [uid(min), notas, contenido, reunion && uid(reunion)]);
    await guardar('  MATERIAL  ');
    for (const n of [11, 13]) {
        await login(n);
        const hoy = (await domingos())[0];
        assert.deepEqual([hoy.contenido, hoy.notas], ['MATERIAL', null]);
        await assert.rejects(() => guardar('x'), /No autorizado/);
    }
    // Una app sin actualizar edita la reunión sin borrar el contenido ni compartir las notas.
    await login(10);
    await sql(`select registrar_reunion_ministerio(${id(1)},hoy_junior(),'Hoy','presencial',0,'INTERNA nueva','[]',${id(4)},0,0)`);
    assert.deepEqual((await domingos()).map(r => [r.notas, r.contenido])[0], ['INTERNA nueva', 'MATERIAL']);
    await guardar('   ', { notas: 'INTERNA hoy' });
    assert.equal((await domingos())[0].contenido, null);
    // Sin zonas no hay contenido, y no queda una reunión a medio guardar.
    await assert.rejects(() => guardar('x', { min: 9, reunion: null }), /no usa zonas/);
    assert.equal((await sql(`select * from reuniones_ministerio where ministerio_id=${id(9)}`)).length, 0);
    // Administración lee ambos campos en la reunión; no entra a las zonas.
    await login(99);
    assert.equal((await sql(`select notas from reuniones_ministerio where id=${id(5)}`))[0].notas, 'INTERNA vieja');
    await assert.rejects(domingos, /No autorizado/);

    // Todo lo que devuelve alumnos, familias o notas, leído por cada persona.
    // Los errores de permiso cuentan como «no ve nada»; cualquier otro, falla.
    const consultas = [
        ...['zonas', 'zona_maestros', 'zona_alumnos', 'zona_inscripciones', 'zona_ultima_baja', 'junior_pendientes', 'zona_reemplazos',
            'clase_zonas', 'asistencias_clase', 'clase_zona_maestros', 'premios_zona', 'alumno_contactos', 'alumno_cuidados',
            'miembros', 'reuniones_ministerio'].map(t => `select * from ${t}`),
        `select * from personas_de_zonas(${id(1)})`,
        `select * from reuniones_de_zonas(${id(1)})`,
        `select * from reuniones_de_mi_ministerio(${id(1)})`,
        `select * from junior_sin_zona(${id(1)})`,
        `select * from accesos_zonas()`,
        `select * from integrantes_de_mi_ministerio(${id(1)})`,
        `select * from candidatos_para_ministerio(${id(1)},'ALUMNO')`,
        ...[2, 3].flatMap(z => [
            `select * from candidatos_para_zona(${id(z)},'ALUMNO')`,
            ...[4, 5].map(r => `select * from nomina_zona(${id(z)},${id(r)})`),
            ...[14, 15].map(m => `select * from datos_alumno_edicion(${id(1)},${id(z)},${id(m)})`)]),
        ...[14, 15].map(m => `select ficha_alumno_zona(${id(1)},${id(m)}) || jsonb_build_object('ficha','FICHA_${m}') f`),
    ];
    const ve = async n => {
        await login(n);
        let todo = '';
        for (const c of consultas) {
            try { todo += JSON.stringify(await sql(c)); }
            catch (e) { if (e.code !== '42501' && !/autorizado/i.test(e.message)) throw new Error(c + ': ' + e.message); }
        }
        const pistas = { [uid(14)]: 'id_A', [uid(15)]: 'id_B' };
        for (const p of ['ALUMNO_A', 'ALUMNO_B', 'FAMILIA_14', 'FAMILIA_15', 'SALUD_14', 'SALUD_15', 'FICHA_14', 'FICHA_15', 'CLASE_2', 'CLASE_3', 'INTERNA']) pistas[p] = p;
        return Object.keys(pistas).filter(p => todo.includes(p)).map(p => pistas[p]).sort();
    };
    const deZona = (z, m, l) => ['ALUMNO_' + l, 'CLASE_' + z, 'FAMILIA_' + m, 'FICHA_' + m, 'SALUD_' + m, 'id_' + l].sort();
    assert.deepEqual(await ve(11), deZona(2, 14, 'A'));
    assert.deepEqual(await ve(12), deZona(3, 15, 'B'));
    // El reemplazo: nombres y clase de hoy, sin familia, salud ni ficha.
    assert.deepEqual(await ve(13), ['ALUMNO_B', 'CLASE_3', 'id_B']);
    assert.deepEqual(await sql(`select reunion_id from clase_zonas`), [{ reunion_id: uid(4) }]);
    assert.ok((await sql(`select fecha_nacimiento f from personas_de_zonas(${id(1)})`)).every(p => p.f === null));
    assert.deepEqual(await ve(18), []);
    assert.deepEqual(await ve(99), ['INTERNA']);
    assert.deepEqual(await ve(10), [...new Set([...deZona(2, 14, 'A'), ...deZona(3, 15, 'B'), 'INTERNA'])].sort());

    await db.exec('reset role;set role anon');
    await denied(() => guardar('x'));
    await denied(domingos);
    console.log('UPA-34 OK');
} catch (e) {
    console.error(e.message, e.code, e.where, e.position, e.detail, e.stack?.slice(0, 600));
    process.exitCode = 1;
} finally {
    await db.close();
}
