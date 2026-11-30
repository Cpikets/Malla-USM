import { useId, useState } from 'react';
import { History } from 'lucide-react';
import { Badge } from '@/frontend/components/ui/badge';
import { Button } from '@/frontend/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/frontend/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/frontend/components/ui/dialog';
import { Label } from '@/frontend/components/ui/label';
import { getAcademicContextId } from '@/shared/lib/academicOrganizer';
import { useAcademicStore } from '@/shared/store/useAcademicStore';
import type { GradeHistoryEntry } from '@/shared/types/organizer';

const weight = (value: number) => `${Number((value <= 1 ? value * 100 : value).toFixed(3))}%`;
function SavedConfiguration({ entry }: { entry: GradeHistoryEntry }) {
  const formula = entry.config.formulaConfig;
  const blocks = formula ? formula.subFormulas.map(b => ({ id: b.id, name: `${b.name} (${b.code})`, weight: b.weightInFinal, minimum: b.minGradeRequired, rule: b.type === 'drop_worst' ? `Descarta ${b.dropWorstCount} peores notas` : b.type === 'weighted' ? 'Promedio ponderado' : 'Promedio simple', bonus: b.bonusPoints || 0, evalBonus: b.evalBonusPoints || 0, evaluations: b.evaluations }))
    : entry.config.groups.map(g => ({ id: g.id, name: g.name, weight: g.weight, minimum: g.minGrade, rule: g.hasRecoveryExam ? `Recuperativa: ${g.recoveryGrade ?? 'Sin nota'}` : 'Sin recuperativa', bonus: 0, evalBonus: 0, evaluations: g.evaluations }));
  return <div className="space-y-4">
    {formula && <div className="space-y-2 rounded-md bg-muted/40 p-3 text-sm"><p className="font-medium">Fórmula guardada</p><code className="block break-words whitespace-pre-wrap">{formula.expression}</code>
      <p>Aprobación: {formula.passingGrade}. Penalización: {formula.applyPenaltyRule ? 'Activada' : 'Desactivada'}. Multiplicador: {formula.finalGradeMultiplier ?? 1}. Bonificación final: {formula.finalGradeBonusPoints ?? 0} puntos.</p>
      {formula.piecewiseAlpha && <p>α({formula.piecewiseAlpha.baseBlockCode}) → {formula.piecewiseAlpha.targetBlockCode}; umbrales {formula.piecewiseAlpha.minThreshold}–{formula.piecewiseAlpha.maxThreshold}; máximo {formula.piecewiseAlpha.maxAlpha}.</p>}
      {formula.syllabusRequirementsNote && <p className="whitespace-pre-wrap">{formula.syllabusRequirementsNote}</p>}
    </div>}
    {blocks.map(b => <section key={b.id} className="space-y-2"><h4 className="text-sm font-semibold">{b.name}</h4><p className="text-xs text-muted-foreground">{b.rule}. Peso: {weight(b.weight)}. Mínimo: {b.minimum ?? 'Sin mínimo'}. Bonos de bloque/evaluación: {b.bonus}/{b.evalBonus}.</p>
      <ul className="divide-y rounded-md border">{b.evaluations.map(ev => { const meta = entry.evaluationMetadata.find(m => m.blockId === b.id && m.evaluationId === ev.id); return <li key={ev.id} className="space-y-1 p-2 text-xs"><div className="flex flex-wrap justify-between gap-2"><span className="font-medium">{ev.name} · {weight(ev.weight)}</span><span>{ev.score === null ? 'Sin nota' : `Nota registrada: ${ev.score}`}</span></div>{meta?.date && <p>Fecha: {meta.date}</p>}{meta?.description && <p className="whitespace-pre-wrap break-words text-muted-foreground">{meta.description}</p>}</li>; })}</ul>
    </section>)}
    {formula && entry.config.groups.filter(g => g.hasRecoveryExam).map(g => <p key={g.id} className="text-xs text-muted-foreground">{g.name} · Recuperativa registrada: {g.recoveryGrade ?? 'Sin nota'}</p>)}
  </div>;
}

export function GradeHistoryDialog() {
  const id = useId();
  const state = useAcademicStore();
  const [period, setPeriod] = useState('');
  const history = state.organizer.gradeHistory.filter(e => e.contextId === getAcademicContextId(state));
  const periods = [...new Set(history.map(e => e.period))].sort().reverse();
  const selected = periods.includes(period) ? period : periods[0] || '';
  return <Dialog><DialogTrigger asChild><Button type="button" variant="outline" size="sm" className="gap-1.5"><History className="h-3.5 w-3.5" />Historial</Button></DialogTrigger>
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>Historial de notas</DialogTitle><DialogDescription>Copias de las notas y fórmulas registradas antes de cambiar de período, plan, plantilla o retirar un ramo. Los resultados del simulador de examen no se convierten en notas.</DialogDescription></DialogHeader>
      {periods.length ? <div className="space-y-4"><Label htmlFor={id}>Período archivado</Label><select id={id} value={selected} onChange={e => setPeriod(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">{periods.map(p => <option key={p}>{p}</option>)}</select>
        {history.filter(e => e.period === selected).map(entry => <Card key={entry.id}><CardHeader className="pb-3"><CardTitle className="text-base">{entry.sigla} · {entry.courseName}</CardTitle><Badge variant="secondary" className="w-fit">{entry.period}{entry.example ? ' · Escenario de ejemplo, notas simuladas' : ''}</Badge></CardHeader><CardContent><SavedConfiguration entry={entry} /></CardContent></Card>)}
      </div> : <p className="py-6 text-center text-sm text-muted-foreground">Aún no hay notas archivadas para esta carrera y malla.</p>}
    </DialogContent>
  </Dialog>;
}
