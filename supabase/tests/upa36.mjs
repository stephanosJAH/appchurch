// Desde la raíz, dependencias de prueba aisladas del proyecto Expo:
// npm install --prefix supabase/tests --no-save --no-package-lock --ignore-scripts @electric-sql/pglite@0.6.4
// node supabase/tests/upa36.mjs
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
create function miembro_tiene_cuenta(p_miembro uuid) returns bool language sql security definer as $$
  select exists(select 1 from profiles where miembro_id=p_miembro);
$$;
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

    const denied = async f => assert.rejects(f, e => e.code === '42501');
    const ficha = (m = 14) => one("select ficha_alumno_zona(" + id(1) + "," + id(m) + ")");
    const lista = (r, m, p) => db.exec("reset role;insert into clase_zonas(reunion_id,zona_id) values (" + id(r) + "," + id(2) + ");insert into asistencias_clase values (" + [r, 2, m].map(id) + "," + p + ")");
    const contacto = (m = 14) => sql("insert into alumno_contactos(ministerio_id,miembro_id,nombre,telefono,es_emergencia) values (" + id(1) + "," + id(m) + ",'Ana','11',true) returning *");
    const cuidados = () => sql("insert into alumno_cuidados(ministerio_id,miembro_id,alergias) values (" + id(1) + "," + id(14) + ",'maní') on conflict (ministerio_id,miembro_id) do update set alergias=excluded.alergias returning *");
    const cuantos = t => one("select count(*) from " + t);

    // Datos previos a 0057: alta hace 3 días, pero presente hace 7.
    await db.exec("update zona_alumnos set created_at=now()-interval '3 days' where miembro_id=" + id(14));
    await lista(5, 14, true);
    await db.exec(fs.readFileSync('supabase/migrations/0057_ficha_alumno.sql', 'utf8'));
    assert.equal(await one("select hoy_junior()-desde from zona_inscripciones where miembro_id=" + id(14)), 7);

    // Una lista anterior a la inscripción no genera ausencias.
    await db.exec("insert into reuniones_ministerio(id,ministerio_id,fecha) values (" + id(6) + "," + id(1) + ",hoy_junior()-8)");
    await lista(6, 14, false);
    await lista(4, 14, false);
    await login(11);
    let f = await ficha();
    const mismoCiclo = await one("select ciclo_de(hoy_junior()-7)=ciclo_actual()");
    assert.deepEqual([f.presentes, f.ausentes], [mismoCiclo ? 1 : 0, 1]);
    assert.equal(f.zonas.length, 1);
    assert.ok(f.ultima_asistencia);

    // El titular gestiona solo a los alumnos de su zona.
    assert.equal(id((await contacto())[0].actualizado_por.slice(-2)), id(11));
    await cuidados();
    await cuidados();
    await denied(() => contacto(15));
    await denied(() => ficha(15));
    await denied(() => sql("update alumno_contactos set miembro_id=" + id(15)));
    await denied(() => sql("select * from zona_inscripciones"));
    // Un contacto de emergencia sin teléfono no sirve.
    await assert.rejects(() => sql("insert into alumno_contactos(ministerio_id,miembro_id,nombre,es_emergencia) values (" + id(1) + "," + id(14) + ",'X',true)"), e => e.code === '23514');

    // Titular de otra zona, reemplazo de hoy y cuenta sin zonas: nada.
    await login(10);
    await sql("insert into zona_reemplazos(reunion_id,zona_id,ministerio_id,miembro_id) values (" + [4, 2, 1, 13].map(id) + ")");
    for (const n of [12, 13, 14]) {
        await login(n);
        await denied(() => ficha());
        await denied(() => contacto());
        await denied(cuidados);
        assert.equal(await cuantos('alumno_contactos'), 0);
        assert.equal(await cuantos('alumno_cuidados'), 0);
    }
    await login(13);
    assert.equal(await cuantos('zona_alumnos'), 1); // La cobertura conserva la lista.
    await login(99);
    assert.equal(await cuantos('alumno_cuidados'), 1);

    // Con el traslado, la ficha pasa al nuevo titular y conserva los totales.
    await login(10);
    await sql("update zona_alumnos set zona_id=" + id(3) + " where miembro_id=" + id(14));
    await login(11);
    await denied(() => ficha());
    assert.equal(await cuantos('alumno_contactos'), 0);
    await login(12);
    f = await ficha();
    assert.deepEqual(f.zonas.map(z => z.zona), ['B', 'A']);
    assert.equal(f.ausentes, 1);

    // Deshacer el traslado el mismo día no ensucia el historial.
    await login(10);
    await sql("update zona_alumnos set zona_id=" + id(2) + " where miembro_id=" + id(14));
    f = await ficha();
    assert.equal(f.zonas.length, 1);
    assert.equal(f.zonas[0].hasta, null);

    // Tras la baja nadie lee; al reinscribirlo se recupera.
    await sql("delete from zona_alumnos where miembro_id=" + id(14));
    await denied(() => ficha());
    assert.equal(await cuantos('alumno_contactos'), 0);
    await login(11);
    await sql("insert into zona_alumnos(ministerio_id,zona_id,miembro_id) values (" + [1, 2, 14].map(id) + ")");
    assert.equal((await ficha()).zonas.length, 1);
    assert.equal(await cuantos('alumno_contactos'), 1);

    // Edición de datos del padrón desde Junior (0058).
    await db.exec("reset role");
    await db.exec(fs.readFileSync("supabase/migrations/0058_editar_alumno.sql", "utf8"));
    const datos = () => sql("select * from datos_alumno_edicion(" + [1,2,14].map(id) + ")");
    const editar = (zona = 2, fecha = "hoy_junior()-1000", nombre = " Ana ") =>
        db.query("select editar_alumno_zona(" + [1,zona,14].map(id) + ",$1,' Pérez ','F'," + fecha + ")", [nombre]);
    await login(10);
    assert.equal((await datos()).length, 0); // Cuenta vinculada.
    await denied(() => editar());
    await login(99);
    await editar();
    await db.exec("reset role;delete from profiles where miembro_id=" + id(14));
    for (const usuario of [11,12,13]) {
        await login(usuario);
        assert.equal((await datos()).length, 0);
        await denied(() => editar());
    }
    await login(10);
    await denied(() => editar(3));
    await assert.rejects(() => editar(2, "hoy_junior()+1"), /menor/);
    await assert.rejects(() => editar(2, "hoy_junior()-8000"), /menor/);
    await assert.rejects(() => editar(2, "null", "  "), /nombre/);
    await editar(2, "null", " Alicia ");
    assert.deepEqual(await datos(), [{nombre:"Alicia", apellido:"Pérez", sexo:"F", fecha_nacimiento:null}]);
    assert.equal((await ficha()).zonas.length, 1);
    assert.equal(await cuantos("alumno_contactos"), 1);
    await sql("update zona_alumnos set zona_id="+id(3)+" where miembro_id="+id(14));
    await denied(() => editar());
    await sql("update zona_alumnos set zona_id="+id(2)+" where miembro_id="+id(14));

    // 0059. Simular los lectores de padrón previos a Junior con permisos
    // amplios para comprobar que el filtro restrictivo se aplica también a admin.
    await db.exec(`
      reset role;
      alter table miembros alter column id set default gen_random_uuid();
      alter table miembros add column telefono text, add column email text, add column mostrar_contacto boolean default true;
      alter table profiles add column rol text default 'miembro', add column nombre_completo text, add column username text;
      update profiles set nombre_completo='Prueba';
      create table ministerio_lideres(ministerio_id uuid, profile_id uuid);
      create table reuniones(id uuid, discipulado_id uuid, fecha date, tema text);
      create table asistencias(reunion_id uuid, miembro_id uuid, presente bool);
      create table asistencias_ministerio(reunion_id uuid, miembro_id uuid, presente bool);
      create table participaciones(miembro_id uuid, discipulado_id uuid, activo boolean);
      create function es_obrero() returns bool language sql as $$ select true $$;
      create function es_discipulador_de(uuid) returns bool language sql as $$ select true $$;
      create function participo_del_ministerio(uuid) returns bool language sql as $$ select true $$;
      create function puede_publicar_predicas() returns bool language sql as $$ select true $$;
      create function similarity(text,text) returns real language sql as $$ select 1::real $$;
      alter table miembros enable row level security;
      alter table profiles enable row level security;
      grant select,update,delete on miembros,profiles to authenticated;
      -- Como en producción: la primera versión de 0028, sin ya_participa.
      create function candidatos_para_discipulado(p_discipulado uuid, p_texto text)
        returns table(id uuid,nombre text,apellido text,telefono_parcial text,similitud real)
        language sql as $$ select null::uuid,null::text,null::text,null::text,null::real where false $$;
      create policy acceso_previo on miembros for all to authenticated using (true);
      create policy perfiles_previos on profiles for all to authenticated using (true);
      insert into miembros(id,nombre,fecha_nacimiento) values
        (${id(20)},'Cumple mañana',(hoy_junior()-interval '13 years')::date+1),
        (${id(21)},'Cumple hoy',(hoy_junior()-interval '13 years')::date),
        (${id(22)},'Sin fecha',null);
      insert into ministerio_miembros values (${id(1)},${id(20)},true);
      insert into reuniones values (${id(8)},${id(9)},hoy_junior(),'Prueba');
      insert into asistencias values (${id(8)},${id(20)},true);
      insert into asistencias_ministerio values (${id(4)},${id(20)},true);
      insert into participaciones values (${id(99)},${id(9)},true);
    `);
    await db.exec(fs.readFileSync("supabase/migrations/0059_privacidad_junior.sql", "utf8"));
    assert.equal(await one("select has_function_privilege('anon','candidatos_para_discipulado(uuid,text)','execute')"), false);
    assert.equal(await one("select has_function_privilege('authenticated','candidatos_para_discipulado(uuid,text)','execute')"), true);
    const visible = n => one("select exists(select 1 from miembros where id=" + id(n) + ")");
    const pendientes = () => sql("select * from junior_sin_zona(" + id(1) + ")");
    const marcar = n => sql("select marcar_junior(" + id(1) + "," + (n ? id(n) : "null") + ",'Junior prueba',null,'F',null,null)");
    const personas = () => sql("select * from personas_de_zonas(" + id(1) + ") where zona_id is not null");
    await login(99);
    assert.equal(await visible(20),false);
    assert.equal(await visible(21),true);
    assert.equal(await visible(22),true);
    assert.equal(await visible(14),false);
    assert.equal(await cuantos("zona_alumnos"),0);
    await denied(pendientes);
    await assert.rejects(personas,/No autorizado/);
    await denied(() => ficha());
    assert.equal((await datos()).length,0);
    await marcar(22);
    await marcar(null);
    assert.equal(await visible(22),false);
    for (const fuente of ["padron_para_asistencia()", "candidatos_para_perfil("+id(99)+")",
      "buscar_padron_para_aprobar('prueba')", "candidatos_para_discipulado("+id(9)+",'prueba')",
      "candidatos_para_ministerio("+id(1)+",'prueba')", "integrantes_de_mi_ministerio("+id(1)+")",
      "asistentes_de_reunion("+id(8)+")"]) {
        const filas = await sql("select * from "+fuente);
        assert(!filas.some(m=>["Cumple mañana","Junior prueba","Alicia"].includes(m.nombre)),fuente);
    }
    for (const fuente of ["reuniones_de_mi_grupo("+id(9)+")","reuniones_de_mi_ministerio("+id(1)+")"]) {
        assert((await sql("select * from "+fuente)).every(r=>r.participantes.length===0),fuente);
    }
    await login(11);
    assert.equal((await personas()).length,1);
    await denied(pendientes);
    await denied(()=>marcar(null));
    assert(!(await sql("select * from candidatos_para_zona("+id(2)+",'prueba')")).some(m => m.nombre==="Junior prueba" || m.nombre==="M15" || m.nombre==="Cumple mañana"));
    const asignar = () => sql("insert into zona_alumnos(ministerio_id,zona_id,miembro_id) values ("+[1,2,22].map(id)+")");
    await denied(asignar);
    await login(10);
    assert.equal((await personas()).length,2);
    assert.equal((await pendientes()).length,3);
    assert.equal(await visible(20),false);
    await asignar();
    assert.equal((await pendientes()).length,2);
    assert.equal((await personas()).length,3);
    assert.equal(await visible(22),false);
    await sql("delete from zona_alumnos where miembro_id="+id(22));
    assert.equal(await visible(22),false);
    await db.exec("reset role;update miembros set fecha_nacimiento=(hoy_junior()-interval '13 years')::date where id="+id(22));
    await login(99);
    assert.equal(await visible(22),true);

    await db.exec("reset role");
    await db.exec(fs.readFileSync("supabase/migrations/0060_alta_junior.sql","utf8"));
    await login(11);
    const nuevo = (await sql("select crear_alumno_zona("+id(2)+",'Duplicado',null,'M',null) as id"))[0].id;
    const borrar = (m) => sql("select eliminar_duplicado_junior("+id(1)+","+m+")");
    await denied(()=>borrar("'"+nuevo+"'"));
    await login(10);
    await denied(()=>borrar(id(22)));
    const buscarJunior = (texto) => sql("select * from candidatos_para_zona("+id(2)+",'"+texto+"')");
    assert((await buscarJunior("Junior prueba")).length > 0);
    await db.exec("reset role;insert into miembros(nombre) values ('Solo padron')");
    await login(10);
    assert.equal((await buscarJunior("Solo padron")).length,0);
    await login(11);
    assert.equal((await buscarJunior("Junior prueba")).length,0);
    await db.exec("reset role; create table prueba_historial(miembro_id uuid references miembros(id) on delete cascade); insert into prueba_historial values ('"+nuevo+"')");
    await login(10);
    await assert.rejects(()=>borrar("'"+nuevo+"'"), /historial/);
    await db.exec("reset role; drop table prueba_historial");
    await db.exec("reset role;insert into profiles(id,miembro_id) values(gen_random_uuid(),'"+nuevo+"')");
    await login(10);
    await assert.rejects(()=>borrar("'"+nuevo+"'"), /cuenta asociada/);
    await db.exec("reset role;delete from profiles where miembro_id='"+nuevo+"'");
    await login(10);
    await borrar("'"+nuevo+"'");
    await db.exec("reset role");
    assert.equal((await sql("select id from miembros where id='"+nuevo+"'")).length,0);

    // 0064. Uso de imagen: mismos lectores que los cuidados; sin fila, no autorizado.
    await db.exec(fs.readFileSync("supabase/migrations/0064_autorizacion_imagen_junior.sql", "utf8"));
    const imagen = (valor, m = 14) => sql("insert into alumno_imagen(ministerio_id,miembro_id,autorizado) values (" + id(1) + "," + id(m) + "," + valor + ") on conflict (ministerio_id,miembro_id) do update set autorizado=excluded.autorizado returning *");
    for (const [n, m] of [[11, 14], [10, 15]]) {
        await login(n);
        assert.equal(await cuantos('alumno_imagen'), 0);
        assert.equal((await imagen(true, m))[0].autorizado, true);
        const [fila] = await imagen(false, m);
        assert.equal(fila.autorizado, false);
        assert.equal(id(fila.actualizado_por.slice(-2)), id(n));
        await db.exec("reset role;delete from alumno_imagen");
    }
    await login(11);
    await imagen(true);
    await denied(() => imagen(true, 15));
    await denied(() => sql("update alumno_imagen set miembro_id=" + id(15)));
    await denied(() => sql("delete from alumno_imagen"));
    // Titular de otra zona, reemplazo de hoy, alumno y admin sin asignación.
    for (const n of [12, 13, 14, 99]) {
        await login(n);
        assert.equal(await cuantos('alumno_imagen'), 0);
        await denied(() => imagen(false));
    }
    await db.exec("reset role;set role anon");
    await denied(() => sql("select * from alumno_imagen"));
    await db.exec("reset role");
    assert.equal(await one("select autorizado from alumno_imagen where miembro_id=" + id(14)), true);

    // 0065. Hobbies y gustos: mismo corte.
    await db.exec(fs.readFileSync("supabase/migrations/0065_gustos_alumno.sql", "utf8"));
    const gustos = (m = 14, texto = "'Fútbol'") => sql("insert into alumno_gustos(ministerio_id,miembro_id,gustos) values (" + id(1) + "," + id(m) + "," + texto + ") on conflict (ministerio_id,miembro_id) do update set gustos=excluded.gustos returning *");
    await login(10);
    await gustos(15);
    await login(11);
    await gustos(14, "null");
    assert.equal((await gustos())[0].gustos, 'Fútbol');
    assert.equal(await cuantos('alumno_gustos'), 1);
    await denied(() => gustos(15));
    await assert.rejects(() => gustos(14, "repeat('x',501)"), e => e.code === '23514');
    await login(12);
    assert.deepEqual((await sql("select miembro_id from alumno_gustos")).map(f => id(f.miembro_id.slice(-2))), [id(15)]);
    for (const n of [12, 13, 14, 99]) {
        await login(n);
        await denied(() => gustos());
        if (n !== 12) assert.equal(await cuantos('alumno_gustos'), 0);
    }
    await db.exec("reset role;set role anon");
    await denied(() => sql("select * from alumno_gustos"));
    await db.exec("reset role");

    // Borrar una zona o una persona no choca con los triggers.
    await db.exec("reset role;delete from zonas where id=" + id(3));
    await db.exec("delete from miembros where id=" + id(14));
    assert.equal(await cuantos('zona_inscripciones'), 0);
    assert.equal(await cuantos('alumno_contactos'), 0);
    assert.equal(await cuantos('alumno_imagen'), 0);
    assert.equal(await one("select count(*) from alumno_gustos where miembro_id=" + id(14)), 0);
    console.log("OK");
} catch (e) {
    console.error(e.message, e.code, e.where, e.detail, e.stack?.slice(0, 700));
    process.exitCode = 1;
} finally {
    await db.close();
}
