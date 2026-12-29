// Desde la raíz, dependencias de prueba aisladas del proyecto Expo:
// npm install --prefix supabase/tests --no-save --no-package-lock --ignore-scripts @electric-sql/pglite@0.6.4
// node supabase/tests/upa30.mjs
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
create type sexo as enum ('masculino','femenino');
create table ministerios(id uuid primary key,nombre text, activo bool default true);
create table miembros(id uuid primary key,nombre text,apellido text,activo bool default true,fecha_nacimiento date);
create table profiles(id uuid primary key,miembro_id uuid);
create table ministerio_miembros(ministerio_id uuid, miembro_id uuid, activo bool default true,primary key(ministerio_id,miembro_id));
create table reuniones_ministerio(id uuid primary key,ministerio_id uuid, fecha date,tema text,notas text,ofrenda_total numeric default 0,ofrenda_presencial numeric,ofrenda_virtual numeric);
create function es_admin() returns bool language sql as $$select right(auth.uid()::text,2)='99'$$;
create function es_lider_de_ministerio(uuid) returns bool language sql as $$select right(auth.uid()::text,2)='10'$$;
create function es_miembro_activo() returns bool language sql as $$select auth.uid() is not null$$;
alter default privileges grant select,insert,update,delete on tables to authenticated;
`);
    for (const f of fs.readdirSync("supabase/migrations").filter(f => /^005[2-6]/.test(f)).sort()) {
        console.log(f);
        await db.exec(fs.readFileSync('supabase/migrations/' + f, 'utf8'));
    }
    // 1 ministerio, 2/3 zonas, 4 hoy, 5 reunión anterior.
    // 10 líder, 11/12 titulares, 13 integrante, 14–16 alumnos, 99 administrador.
    const id = n => "'00000000-0000-0000-0000-" + String(n).padStart(12, '0') + "'";
    const sql = async (s) => (await db.query(s)).rows;
    const login = async (n) => db.exec("set role authenticated;set test.uid=" + id(n));
    const one = async (s) => Object.values((await sql(s))[0])[0];
    await db.exec(`
insert into ministerios(id,nombre,tiene_zonas) values (${id(1)},'Junior',true);
insert into zonas(id,ministerio_id,nombre) values (${id(2)},${id(1)},'A'),(${id(3)},${id(1)},'B');
insert into reuniones_ministerio(id,ministerio_id,fecha) values (${id(4)},${id(1)},hoy_junior()),(${id(5)},${id(1)},hoy_junior()-7);
insert into miembros(id,nombre) values ${[10, 11, 12, 13, 14, 15, 16, 99].map(i => "(" + id(i) + ",'M" + i + "')")};
insert into profiles select id,id from miembros;
insert into ministerio_miembros select ${id(1)},id,true from miembros where nombre in ('M11','M12','M13');
insert into zona_maestros(zona_id,ministerio_id,miembro_id,anio) values (${id(2)},${id(1)},${id(11)},ciclo_actual()),(${id(3)},${id(1)},${id(12)},ciclo_actual());
insert into zona_alumnos(ministerio_id,zona_id,miembro_id) values (${id(1)},${id(2)},${id(14)}),(${id(1)},${id(3)},${id(15)});
`);
    const save = (z, r) => sql("select registrar_lista_zona(" + id(z) + "," + id(r) + ", '[]', '{}', 12)");
    const assign = (n, r = 4) => sql("insert into zona_reemplazos(reunion_id,zona_id,ministerio_id,miembro_id) values (" + [r, 2, 1, n].map(id) + ") returning *");
    const denied = async (f) => assert.rejects(f, e => e.code === '42501');
    const premio = (anio = "ciclo_actual()") => sql("insert into premios_zona(zona_id,ministerio_id,anio,tipo,miembro_id) values (" + id(2) + "," + id(1) + "," + anio + ",'mejor_alumno'," + id(14) + ")");
    const alta = z => sql("insert into zona_alumnos(ministerio_id,zona_id,miembro_id) values (" + [1, z, 16].map(id) + ")");
    const mover = () => sql("update zona_alumnos set zona_id=" + id(3) + " where miembro_id=" + id(16) + " returning *");
    // Un titular puede dar altas y bajas, pero ni siendo titular de ambas zonas
    // puede trasladar al alumno con UPDATE o simulando una baja y un alta.
    await login(11);
    await premio();
    await denied(() => premio("ciclo_actual()-1"));
    await alta(2);
    await db.exec("reset role;insert into zona_maestros(zona_id,ministerio_id,miembro_id,anio) values (" + [3, 1, 11].map(id) + ",ciclo_actual())");
    await login(11);
    assert.equal((await mover()).length, 0);
    assert.equal((await sql("delete from zona_alumnos where miembro_id=" + id(16) + " returning *")).length, 1);
    await denied(() => alta(3));
    await alta(2);
    await login(10);
    assert.equal((await mover()).length, 1);
    await db.exec("reset role;delete from zona_maestros where miembro_id=" + id(11) + " and zona_id=" + id(3));
    await login(11);
    assert.equal(await one("select count(*) from zonas"), 1);
    await save(2, 4);
    await denied(() => save(3, 4));
    await denied(() => save(2, 5));
    await denied(() => assign(13));
    await login(10);
    await save(2, 5);
    await assign(13);
    await denied(() => assign(12, 5));
    // Reemplazo de alguien sin titularidad: solo zona 2, reunión 4.
    await login(13);
    assert.equal(await one("select count(*) from premios_zona"), 0);
    await denied(() => premio('ciclo_actual()-1'));
    assert.equal((await sql("delete from zona_maestros returning *")).length, 0);
    assert.equal((await sql("update clase_zonas set ofrenda=100 returning *")).length, 0);
    assert.equal(await one("select count(*) from accesos_zonas()"), 1);
    assert.equal(await one("select count(*) from reuniones_de_zonas(" + id(1) + ")"), 1);
    assert.equal(await one("select count(*) from clase_zonas"), 1);
    assert.equal(await one("select count(*) from zona_alumnos"), 1);
    assert.equal(await one("select count(*) from personas_de_zonas(" + id(1) + ") where zona_id is not null"), 1);
    await save(2, 4);
    await denied(() => save(3, 4));
    await denied(() => save(2, 5));
    await denied(() => alta(2));
    await assert.rejects(() => sql("select candidatos_para_zona(" + id(2) + ", 'Ana')"), /No autorizado/);
    await assert.rejects(() => sql("select crear_alumno_zona(" + id(2) + ", 'Ana', null, 'femenino', null)"), /No autorizado/);
    await sql("select registrar_lista_zona(" + id(2) + "," + id(4) + ",jsonb_build_array(jsonb_build_object('miembro_id'," + id(14) + "::uuid,'presente',true)),array[" + id(13) + "::uuid],15)");
    assert.equal(await one("select count(*) from asistencias_clase where presente"), 1);
    assert.equal(Number(await one("select ofrenda from clase_zonas")), 15);
    assert.equal((await sql('delete from zona_alumnos returning *')).length, 0);
    // Revocación inmediata y vencimiento incluso si el reemplazante tiene otra zona.
    await login(10);
    await sql('delete from zona_reemplazos');
    await login(13);
    await denied(() => save(2, 4));
    assert.equal(await one("select count(*) from zona_alumnos"), 0);
    await login(10);
    await assign(12);
    await login(12);
    await save(2, 4);
    await save(3, 4);
    assert.equal(await one("select count(*) from mis_zonas()"), 1);
    await db.exec("reset role;create or replace function public.hoy_junior() returns date language sql stable as $$select (now() at time zone 'America/Argentina/Buenos_Aires')::date + 1$$");
    await login(12);
    await denied(() => save(2, 4));
    assert.equal(await one("select count(*) from accesos_zonas() where reunion_id is not null"), 0);
    await login(99);
    await save(3, 5);
    console.log("UPA-30 OK");
}
catch (e) {
    console.error(e.message, e.code, e.where, e.position, e.detail, e.stack?.slice(0, 400));
    process.exitCode = 1;
}
finally {
    await db.close();
}
