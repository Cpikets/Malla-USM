import { useEffect, useId, useState, type FormEvent } from 'react';
import { useAcademicStore } from '@/shared/store/useAcademicStore';
import { sigaService, type SigaCatalogCourse } from '@/curricula/services/sigaService';
import { Button } from '@/frontend/components/ui/button';
import { Input } from '@/frontend/components/ui/input';
import { Label } from '@/frontend/components/ui/label';

export function ExternalEnrollment({ mode }: { mode: 'siga' | 'manual' }) {
  const state = useAcademicStore();
  const id = useId();
  const [catalog, setCatalog] = useState<SigaCatalogCourse[]>([]);
  const [loading, setLoading] = useState(false);
  const [catalogPeriod, setCatalogPeriod] = useState('');
  const [query, setQuery] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [credits, setCredits] = useState('');
  const [program, setProgram] = useState('');
  const [institution, setInstitution] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (mode !== 'siga') return;
    let alive = true;
    setLoading(true);
    sigaService.getPeriodCatalog(state.curriculum.sede, state.curriculum.jornada, state.organizer.activePeriod).then(r => { if (alive) { setCatalog(r.courses); setCatalogPeriod(r.periodo); } }).catch(() => { if (alive) setMessage('No se pudo cargar SIGA. Puedes registrar el ramo manualmente.'); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [mode, state.curriculum.sede, state.curriculum.jornada, state.organizer.activePeriod]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    const sct = credits.trim() ? Number(credits) : undefined;
    const key = state.registerExternalCourse({ sigla: code, nombre: name, creditsSct: sct, program, institution, source: 'manual' });
    setMessage(key ? 'Ramo externo inscrito. Puedes configurar sus evaluaciones y abrir su organizador en Ramos en Curso.' : 'Revisa código, nombre y créditos SCT: deben ser finitos y no negativos.');
    if (key) { setCode(''); setName(''); setCredits(''); }
  };
  const results = catalog.filter(c => `${c.sigla} ${c.nombre} ${c.departamento}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).slice(0, 30);
  return <section className="min-h-[260px] overflow-y-auto space-y-3 p-1 text-sm">
    <p className="text-xs text-muted-foreground">Período: {state.organizer.activePeriod}. Los ramos externos cuentan en tu carga conocida, sin modificar el avance ni los prerrequisitos de tu malla.</p>
    {mode === 'siga' ? <>
      <Label htmlFor={`${id}-search`}>Buscar en catálogo SIGA</Label><Input id={`${id}-search`} placeholder="Código, nombre o departamento" value={query} onChange={e => setQuery(e.target.value)} />
      {loading ? <p>Cargando catálogo…</p> : catalogPeriod !== state.organizer.activePeriod ? <p role="status">No hay catálogo publicado para {state.organizer.activePeriod}. Usa el registro manual si corresponde.</p> : results.length ? results.map(c => {
        const inMalla = state.curriculum.ramos.some(r => r.sigla.toUpperCase() === c.sigla.toUpperCase());
        return <div key={c.sigla} className="flex items-center justify-between gap-3 rounded-md border p-3"><div><strong>{c.sigla} · {c.nombre}</strong><p className="text-xs text-muted-foreground">SIGA · {c.parallels.length} paralelos · {inMalla ? 'En tu malla' : 'Fuera de tu malla'}</p></div><Button size="sm" onClick={() => { if (inMalla) { state.enrollCourse(c.sigla); } else state.registerExternalCourse({ sigla: c.sigla, sigaSigla: c.sigla, nombre: c.nombre, source: 'siga' }); setMessage(`${c.sigla} inscrito en ${state.organizer.activePeriod}.`); }}>Inscribir</Button></div>;
      }) : <p>Sin resultados. Si el ramo no está en SIGA, usa Registro externo manual.</p>}
    </> : <form onSubmit={save} className="space-y-3">
      <p className="text-xs text-muted-foreground">Procedencia: ingresado por ti. No se crean horarios ni reglas oficiales del programa.</p>
      <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor={`${id}-code`}>Código / sigla</Label><Input id={`${id}-code`} value={code} onChange={e => setCode(e.target.value)} maxLength={80} required /></div><div><Label htmlFor={`${id}-name`}>Nombre del ramo</Label><Input id={`${id}-name`} value={name} onChange={e => setName(e.target.value)} maxLength={200} required /></div></div>
      <div><Label htmlFor={`${id}-credits`}>Créditos SCT (opcional)</Label><Input id={`${id}-credits`} type="number" min="0" step="any" value={credits} onChange={e => setCredits(e.target.value)} placeholder="Sin informar" /></div>
      <div><Label htmlFor={`${id}-program`}>Programa (opcional)</Label><Input id={`${id}-program`} value={program} onChange={e => setProgram(e.target.value)} maxLength={200} /></div>
      <div><Label htmlFor={`${id}-institution`}>Institución (opcional)</Label><Input id={`${id}-institution`} value={institution} onChange={e => setInstitution(e.target.value)} maxLength={200} /></div>
      <Button type="submit">Inscribir ramo externo</Button>
    </form>}
    {message && <p role="status" className="text-xs">{message}</p>}
  </section>;
}
