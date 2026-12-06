import { useId, useState, type FormEvent } from "react";
import { Button } from "@/frontend/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/frontend/components/ui/dialog";
import { Label } from "@/frontend/components/ui/label";
import {
  USM_BAR_DAYS,
  USM_BLOCK_PAIRS,
} from "@/curricula/services/sigaService";
import { normalizeCourseKey } from "@/shared/lib/courseIdentity";
import { validTutorialSlots } from "@/shared/lib/academicOrganizer";
import { useAcademicStore } from "@/shared/store/useAcademicStore";

export function TeachingAssistantships({
  period,
  contextId,
}: {
  period: string;
  contextId: string;
}) {
  const state = useAcademicStore();
  const entries = state.organizer.teachingAssistantships.filter(
    (e) => e.period === period && e.contextId === contextId,
  );
  const id = useId();
  const [open, setOpen] = useState(false);
  const [courseKey, setCourseKey] = useState("");
  const [evidence, setEvidence] = useState<"approved" | "history" | "manual">(
    "manual",
  );
  const [day, setDay] = useState("0");
  const [blocks, setBlocks] = useState<number[]>([]);
  const [error, setError] = useState("");

  const [editing, setEditing] = useState("");
  const [draft, setDraft] = useState<Array<{ day: number; blocks: number[] }>>(
    [],
  );
  const courses = [
    ...state.curriculum.ramos.map((course) => ({
      id: course.sigla,
      sigla: course.sigla,
      name: course.nombre,
      courseId: undefined as string | undefined,
      approved: Boolean(state.approvedCourses[course.sigla.toUpperCase()]),
      history: state.organizer.gradeHistory.some(
        (h) =>
          !h.example &&
          normalizeCourseKey(h.sigla) === normalizeCourseKey(course.sigla),
      ),
    })),
    ...Object.values(state.externalCourses).map((course) => ({
      id: course.id,
      sigla: course.sigla,
      name: course.nombre,
      courseId: course.id,
      approved: false,
      history: false,
    })),
  ].filter(
    (course, index, all) =>
      all.findIndex((other) => other.id === course.id) === index,
  );

  const selected = courses.find((course) => course.id === courseKey);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !validTutorialSlots(Number(day), blocks)) {
      setError("Selecciona un ramo, un día y al menos un bloque válido.");
      return;
    }
    if (
      !state.addTeachingAssistantship({
        courseId: selected.courseId,
        contextId,
        sigla: selected.sigla,
        courseName: selected.name,
        period,
        evidence,
        slots: [{ day: Number(day), blocks }],
      })
    ) {
      setError(
        "No se pudo guardar. Revisa los datos o si ya existe esa actividad.",
      );
      return;
    }
    setOpen(false);
    setBlocks([]);
    setError("");
  };

  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Mis ayudantías como ayudante</h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setCourseKey(courses[0]?.id || "");
            setEvidence("manual");
            setDay("0");
            setBlocks([]);
            setError("");
            setOpen(true);
          }}
          disabled={!courses.length}
        >
          Registrar ayudantía
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Actividad independiente de tus ramos inscritos. Puedes elegir un ramo
        aprobado, con antecedente histórico o identificarlo manualmente sin
        alterar su estado académico.
      </p>
      {!entries.length ? (
        <p className="text-xs text-muted-foreground">
          No hay ayudantías propias registradas para este período.
        </p>
      ) : (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-md border p-2 text-xs">
              <strong>
                {entry.sigla} · {entry.courseName}
              </strong>
              {entry.slots.map((slot, index) => (
                <p key={index}>
                  {USM_BAR_DAYS[slot.day]} · Bloques {slot.blocks.join(", ")}
                </p>
              ))}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setError("");
                  setEditing(entry.id);
                  setDraft(entry.slots);
                }}
              >
                Editar horario
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (
                    window.confirm(
                      "¿Eliminar la ayudantía de " + entry.courseName + "?",
                    )
                  )
                    state.changeTeachingSlots(
                      entry.id,
                      contextId,
                      period,
                      null,
                    );
                }}
              >
                Eliminar
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(value) => {
          if (!value) setEditing("");
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Editar horario</DialogTitle>
            <DialogDescription>
              {entries.find((a) => a.id === editing)?.courseName} · {period}
            </DialogDescription>
          </DialogHeader>
          {USM_BAR_DAYS.map((name, dayIndex) => (
            <fieldset key={name}>
              <legend>{name}</legend>
              <div className="grid grid-cols-8 gap-1">
                {Array.from({ length: 16 }, (_, i) => i + 1).map((block) => {
                  const selectedBlocks = draft
                    .filter((slot) => slot.day === dayIndex)
                    .flatMap((slot) => slot.blocks);
                  return (
                    <label key={block}>
                      <input
                        type="checkbox"
                        checked={selectedBlocks.includes(block)}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...selectedBlocks, block].sort((a, b) => a - b)
                            : selectedBlocks.filter((b) => b !== block);
                          setDraft([
                            ...draft.filter((slot) => slot.day !== dayIndex),
                            ...(next.length
                              ? [{ day: dayIndex, blocks: next }]
                              : []),
                          ]);
                        }}
                      />{" "}
                      {block}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          {error && <p role="alert">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing("")}>
              Cancelar
            </Button>
            <Button
              disabled={!draft.length}
              onClick={() => {
                if (
                  state.changeTeachingSlots(editing, contextId, period, draft)
                )
                  setEditing("");
                else
                  setError(
                    "Revisa los bloques o si ya existe otra ayudantía con ese horario.",
                  );
              }}
            >
              Guardar cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Registrar ayudantía impartida</DialogTitle>
            <DialogDescription>
              Período de la actividad: {period}. Este registro no inscribe el
              ramo ni modifica notas.
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={submit}>
            <div className="space-y-2">
              <Label htmlFor={`${id}-course`}>Ramo ya cursado</Label>
              <select
                id={`${id}-course`}
                value={courseKey}
                onChange={(event) => setCourseKey(event.target.value)}
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                required
              >
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.sigla} · {course.name}
                    {course.approved
                      ? " · aprobado"
                      : course.history
                        ? " · historial"
                        : " · identificación manual"}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-evidence`}>Antecedente</Label>
              <select
                id={`${id}-evidence`}
                value={evidence}
                onChange={(event) =>
                  setEvidence(event.target.value as typeof evidence)
                }
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              >
                <option value="approved" disabled={!selected?.approved}>
                  Aprobación registrada
                </option>
                <option value="history" disabled={!selected?.history}>
                  Historial de período anterior
                </option>
                <option value="manual">Identificación manual</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-day`}>Día</Label>
              <select
                id={`${id}-day`}
                value={day}
                onChange={(event) => setDay(event.target.value)}
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              >
                {Array.from({ length: 7 }, (_, value) => (
                  <option key={value} value={value}>
                    {USM_BAR_DAYS[value]}
                  </option>
                ))}
              </select>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Bloques</legend>
              {USM_BLOCK_PAIRS.filter((pair) =>
                pair.blocks.every((block) => block <= 16),
              ).map((pair) => (
                <div key={pair.pair} className="space-y-1">
                  <p className="text-xs text-muted-foreground">
                    Bloques {pair.pair} · {pair.time}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {pair.blocks.map((block) => (
                      <label
                        key={block}
                        className="flex items-center gap-2 rounded-md border p-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={blocks.includes(block)}
                          onChange={() =>
                            setBlocks((previous) =>
                              previous.includes(block)
                                ? previous.filter((value) => value !== block)
                                : [...previous, block],
                            )
                          }
                        />
                        Bloque {block}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </fieldset>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={!blocks.length}>
                Guardar ayudantía
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
