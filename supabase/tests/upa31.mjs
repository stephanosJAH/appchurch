// Desde la raíz, dependencias de prueba aisladas del proyecto Expo:
// npm install --prefix supabase/tests --no-save --no-package-lock --ignore-scripts @electric-sql/pglite@0.6.4
// node supabase/tests/upa31.mjs
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
// Sin conexión a Supabase. Se simulan solo las tablas y funciones previas a 0052.
const db = new PGlite();
try {
    await db.exec(`
create role authenticated; create role anon;
create schema auth; grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create type sexo as enum ('M','F');
create table ministerios(id uuid primary key,nombre text, activo bool default true);
create table miembros(id uuid primary key,sexo sexo not null default 'M',nombre text,apellido text,activo bool default true,fecha_nacimiento date);
create table profiles(id uuid primary key,miembro_id uuid);
create table ministerio_miembros(ministerio_id uuid, miembro_id uuid, activo bool default true,primary key(ministerio_id,miembro_id));
create table reuniones_ministerio(id uuid primary key,ministerio_id uuid, fecha date,tema text,notas text,ofrenda_total numeric default 0,ofrenda_presencial numeric,ofrenda_virtual numeric);
create function es_admin() returns bool language sql as $$select false$$;
create function es_lider_de_ministerio(uuid) returns bool language sql as $$select right(auth.uid()::text,2)='10'$$;
create function es_miembro_activo() returns bool language sql as $$select auth.uid() is not null$$;
grant select on miembros to authenticated;
alter default privileges grant select,insert,update,delete on tables to authenticated;
`);
    for (const f of fs.readdirSync('supabase/migrations').filter(f => /^(005[2-7]|0061)/.test(f)).sort())
        await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));

    // 1 ministerio, 2/3 zonas A/B. Reuniones: 4 hoy, 5 hace 100 días, 6 hace 50.
    // 10 líder, 11/12 titulares de A/B, 13 reemplazo, 14-17 alumnos.
    const id = n => "'00000000-0000-0000-0000-" + String(n).padStart(12, '0') + "'";
    const sql = async s => (await db.query(s)).rows;
    const one = async s => Object.values((await sql(s))[0])[0];
    const login = n => db.exec('set role authenticated;set test.uid=' + id(n));
    const admin = s => db.exec('reset role;' + s);
    const denied = f => assert.rejects(f, e => e.code === '42501');
    const nomina = async (z, r) => (await sql(`select nombre, otra_zona from nomina_zona(${id(z)},${id(r)})`))
        .map(a => a.nombre + (a.otra_zona ? '>' + a.otra_zona : ''));
    const guardar = (z, r, marcas) => sql(`select registrar_lista_zona(${id(z)},${id(r)},'${JSON.stringify(
        Object.entries(marcas).map(([m, presente]) => ({ miembro_id: id(m).slice(1, -1), presente })))}','{}',5)`);
    const guardada = async (z, r) => (await sql(`select m.nombre, presente from asistencias_clase a join miembros m on m.id=a.miembro_id
        where zona_id=${id(z)} and reunion_id=${id(r)} order by 1`)).map(a => a.nombre + (a.presente ? '+' : '-'));
    const mover = (m, z) => sql(`update zona_alumnos set zona_id=${id(z)} where miembro_id=${id(m)}`);

    await db.exec(`
insert into ministerios(id,nombre,tiene_zonas) values (${id(1)},'Junior',true);
insert into zonas(id,ministerio_id,nombre) values (${id(2)},${id(1)},'A'),(${id(3)},${id(1)},'B');
insert into reuniones_ministerio(id,ministerio_id,fecha) values (${id(4)},${id(1)},hoy_junior()),(${id(5)},${id(1)},hoy_junior()-100),(${id(6)},${id(1)},hoy_junior()-50);
insert into miembros(id,nombre) values ${[10, 11, 12, 13, 14, 15, 16, 17].map(i => `(${id(i)},'M${i}')`)};
insert into profiles select id,id from miembros;
insert into ministerio_miembros select ${id(1)},id,true from miembros where nombre in ('M11','M12','M13');
insert into zona_maestros(zona_id,ministerio_id,miembro_id,anio) values (${id(2)},${id(1)},${id(11)},ciclo_actual()),(${id(3)},${id(1)},${id(12)},ciclo_actual());
insert into zona_alumnos(ministerio_id,zona_id,miembro_id) values ${[14, 15, 16].map(m => `(${id(1)},${id(2)},${id(m)})`)};
-- 14: siempre en A. 15: entró a A hace 60 días. 16: A, salió hace 80 y reingresó hace 20.
-- 17: estuvo en A hasta hace 70 días y está en B desde entonces.
update zona_inscripciones set desde=hoy_junior()-200 where miembro_id=${id(14)};
update zona_inscripciones set desde=hoy_junior()-60 where miembro_id=${id(15)};
update zona_inscripciones set desde=hoy_junior()-20 where miembro_id=${id(16)};
insert into zona_alumnos(ministerio_id,zona_id,miembro_id) values (${id(1)},${id(3)},${id(17)});
update zona_inscripciones set desde=hoy_junior()-70 where miembro_id=${id(17)};
insert into zona_inscripciones(ministerio_id,miembro_id,zona_id,desde,hasta) values
 (${id(1)},${id(16)},${id(2)},hoy_junior()-200,hoy_junior()-80),(${id(1)},${id(17)},${id(2)},hoy_junior()-200,hoy_junior()-70);
`);

    // Cada reunión recupera la nómina de su fecha, con traslados y reingresos.
    await login(10);
    assert.deepEqual(await nomina(2, 5), ['M14', 'M16', 'M17']);
    assert.deepEqual(await nomina(2, 6), ['M14', 'M15']);
    assert.deepEqual(await nomina(2, 4), ['M14', 'M15', 'M16']);
    assert.deepEqual(await nomina(3, 5), []);
    assert.deepEqual(await nomina(3, 6), ['M17']);

    // Un alta posterior no se puede cargar en una clase vieja y no queda nada a medias.
    await assert.rejects(() => guardar(2, 5, { 14: true, 15: false }), /no estaban en esta zona/);
    assert.equal(await one('select count(*) from clase_zonas'), 0);
    await guardar(2, 5, { 14: true, 16: false, 17: true });
    assert.deepEqual(await guardada(2, 5), ['M14+', 'M16-', 'M17+']);

    // Titular y reemplazo: solo la nómina de hoy y de su zona.
    await sql(`insert into zona_reemplazos(reunion_id,zona_id,ministerio_id,miembro_id) values (${[4, 2, 1, 13].map(id)})`);
    for (const n of [11, 13]) {
        await login(n);
        assert.equal((await nomina(2, 4)).length, 3);
        await denied(() => nomina(2, 5));
        await denied(() => nomina(3, 4));
    }
    await denied(() => sql(`select ids_nomina_zona(${id(3)},${id(5)})`));
    await login(14);
    await denied(() => nomina(2, 4));

    // Traslado hoy sin lista previa: pasa a la nómina de la zona nueva.
    await login(10);
    await mover(16, 3);
    assert.deepEqual(await nomina(2, 4), ['M14', 'M15']);
    assert.deepEqual(await nomina(3, 4), ['M16', 'M17']);

    // Traslado después de tomar lista: conserva la asistencia y la otra zona avisa.
    await login(11);
    await guardar(2, 4, { 14: true, 15: true });
    await login(10);
    await mover(15, 3);
    assert.deepEqual(await nomina(2, 4), ['M14', 'M15']);
    assert.deepEqual(await nomina(3, 4), ['M15>A', 'M16', 'M17']);
    await login(12);
    await assert.rejects(() => guardar(3, 4, { 15: true, 16: true, 17: true }), /otra zona.*M15 \(A\)/);
    await login(10);
    assert.deepEqual(await guardada(3, 4), []);
    await login(12);
    await guardar(3, 4, { 16: true, 17: false });
    await login(10);
    assert.deepEqual(await guardada(3, 4), ['M16+', 'M17-']);
    assert.deepEqual(await guardada(2, 4), ['M14+', 'M15+']);

    // La corrección sigue siendo el estado final, y una baja conserva lo tomado.
    await sql(`delete from zona_alumnos where miembro_id=${id(14)}`);
    assert.deepEqual(await nomina(2, 5), ['M14', 'M16', 'M17']);
    await guardar(2, 5, { 14: false, 16: true, 17: true });
    assert.deepEqual(await guardada(2, 5), ['M14-', 'M16+', 'M17+']);
    await admin("set role anon");
    await denied(() => nomina(2, 5));
    console.log('UPA-31 OK');
} catch (e) {
    console.error(e.message, e.code, e.where, e.position, e.detail, e.stack?.slice(0, 600));
    process.exitCode = 1;
} finally {
    await db.close();
}
