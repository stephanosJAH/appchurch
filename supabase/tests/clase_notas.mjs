// Desde la raíz, dependencias de prueba aisladas del proyecto Expo:
// npm install --prefix supabase/tests --no-save --no-package-lock --ignore-scripts @electric-sql/pglite@0.6.4
// node supabase/tests/clase_notas.mjs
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
    for (const f of fs.readdirSync('supabase/migrations').filter(f => /^(005[2-7]|006[12])/.test(f)).sort())
        await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));

    // 1 ministerio, 2/3 zonas A/B. Reuniones: 4 hoy, 5 hace 7 días.
    // 10 líder, 11/12 titulares de A/B, 13 reemplazo de A hoy, 14 alumno de A.
    const id = n => "'00000000-0000-0000-0000-" + String(n).padStart(12, '0') + "'";
    const sql = async s => (await db.query(s)).rows;
    const login = n => db.exec('set role authenticated;set test.uid=' + id(n));
    const denied = f => assert.rejects(f, e => e.code === '42501');
    const guardar = (z, r, notas) => db.query(
        `select registrar_clase_zona(${id(z)},${id(r)},'[]','{}',5,$1)`, [notas]);
    const notas = async (z, r) => (await sql(
        `select notas from clase_zonas where zona_id=${id(z)} and reunion_id=${id(r)}`)).map(c => c.notas);

    await db.exec(`
insert into ministerios(id,nombre,tiene_zonas) values (${id(1)},'Junior',true);
insert into zonas(id,ministerio_id,nombre) values (${id(2)},${id(1)},'A'),(${id(3)},${id(1)},'B');
insert into reuniones_ministerio(id,ministerio_id,fecha) values (${id(4)},${id(1)},hoy_junior()),(${id(5)},${id(1)},hoy_junior()-7);
insert into miembros(id,nombre) values ${[10, 11, 12, 13, 14].map(i => `(${id(i)},'M${i}')`)};
insert into profiles select id,id from miembros;
insert into ministerio_miembros select ${id(1)},id,true from miembros where nombre in ('M11','M12','M13');
insert into zona_maestros(zona_id,ministerio_id,miembro_id,anio) values (${id(2)},${id(1)},${id(11)},ciclo_actual()),(${id(3)},${id(1)},${id(12)},ciclo_actual());
insert into zona_alumnos(ministerio_id,zona_id,miembro_id) values (${id(1)},${id(2)},${id(14)});
`);

    // El titular guarda la de hoy; ni otra zona ni otra fecha.
    await login(11);
    await guardar(2, 4, '  **Bien**  ');
    assert.deepEqual(await notas(2, 4), ['**Bien**']);
    await denied(() => guardar(3, 4, 'x'));
    await denied(() => guardar(2, 5, 'x'));
    assert.equal((await sql("update clase_zonas set notas='x' returning *")).length, 0);

    // La app vieja corrige la lista sin borrar las notas.
    await sql(`select registrar_lista_zona(${id(2)},${id(4)},'[]','{}',9)`);
    assert.deepEqual(await notas(2, 4), ['**Bien**']);

    // El maestro de otra zona no las lee, ni alguien sin cobertura.
    for (const n of [12, 13, 14]) {
        await login(n);
        assert.deepEqual(await notas(2, 4), []);
    }

    // El líder lee, corrige fechas anteriores y puede vaciarlas.
    await login(10);
    assert.deepEqual(await notas(2, 4), ['**Bien**']);
    await guardar(2, 5, 'Anterior');
    await sql(`insert into zona_reemplazos(reunion_id,zona_id,ministerio_id,miembro_id) values (${[4, 2, 1, 13].map(id)})`);

    // El reemplazo: solo la clase que cubre.
    await login(13);
    await guardar(2, 4, 'Reemplazo');
    assert.deepEqual(await notas(2, 4), ['Reemplazo']);
    assert.deepEqual(await notas(2, 5), []);
    await denied(() => guardar(2, 5, 'x'));

    await login(10);
    await guardar(2, 4, '   ');
    assert.deepEqual(await notas(2, 4), [null]);

    await db.exec('reset role;set role anon');
    await denied(() => guardar(2, 4, 'x'));
    console.log('Notas de clase OK');
} catch (e) {
    console.error(e.message, e.code, e.where, e.position, e.detail, e.stack?.slice(0, 600));
    process.exitCode = 1;
} finally {
    await db.close();
}
