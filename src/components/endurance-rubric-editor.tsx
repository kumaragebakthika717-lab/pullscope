"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, Loader2, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  ENDURANCE_CATEGORIES,
  ENDURANCE_CATEGORY_ORDER,
  ENDURANCE_MODES,
  ENDURANCE_RESEARCH_NOTE,
  type EnduranceAttribute,
  type EnduranceCategory,
  type EnduranceMode,
} from "@/lib/analysis/endurance";
import { deleteEnduranceAttribute, listEnduranceRubric, resetEnduranceRubric, saveEnduranceAttribute } from "@/lib/analysis/store";
import { cn } from "@/lib/utils";

type Draft = {
  name: string;
  description: string;
  category: EnduranceCategory;
  mode: EnduranceMode;
};

const SELECT_CLASS =
  "h-8 rounded-md border border-input bg-transparent px-2 text-xs text-foreground outline-none focus-visible:border-ring";

export function EnduranceRubricEditor() {
  const [items, setItems] = useState<EnduranceAttribute[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ name: "", description: "", category: "force", mode: "assisted" });
  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newCategory, setNewCategory] = useState<EnduranceCategory>("force");
  const [newMode, setNewMode] = useState<EnduranceMode>("assisted");

  useEffect(() => {
    let alive = true;
    listEnduranceRubric()
      .then((rows) => alive && setItems(rows))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  async function persist(attribute: EnduranceAttribute) {
    setBusy(true);
    try {
      await saveEnduranceAttribute(attribute);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function move(index: number, dir: "up" | "down") {
    if (!items) return;
    const next = dir === "up" ? index - 1 : index + 1;
    if (next < 0 || next >= items.length) return;
    const a = items[index];
    const b = items[next];
    const updated = [...items];
    updated[index] = { ...a, display_order: b.display_order };
    updated[next] = { ...b, display_order: a.display_order };
    setItems(updated.sort((x, y) => x.display_order - y.display_order));
    void persist(updated[index]);
    void persist(updated[next]);
  }

  function startEdit(attribute: EnduranceAttribute) {
    setEditing(attribute.id);
    setDraft({
      name: attribute.name,
      description: attribute.description,
      category: attribute.category,
      mode: attribute.mode,
    });
  }

  async function saveEdit(attribute: EnduranceAttribute) {
    if (!draft.name.trim()) return;
    const next: EnduranceAttribute = {
      ...attribute,
      name: draft.name.trim(),
      description: draft.description.trim(),
      category: draft.category,
      mode: draft.mode,
    };
    setItems((prev) => prev?.map((item) => (item.id === next.id ? next : item)) ?? prev);
    setEditing(null);
    await persist(next);
  }

  async function remove(attribute: EnduranceAttribute) {
    if (!window.confirm(`Remove "${attribute.name}" from the endurance rubric? Past ratings stay stored but hidden.`)) return;
    setItems((prev) => prev?.filter((item) => item.id !== attribute.id) ?? prev);
    try {
      await deleteEnduranceAttribute(attribute.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (!items || !newName.trim()) return;
    const attribute: EnduranceAttribute = {
      id: `end-custom-${crypto.randomUUID()}`,
      name: newName.trim(),
      description: newDescription.trim(),
      category: newCategory,
      mode: newMode,
      metric: null,
      evidence: "Custom attribute — no published source attached.",
      display_order: Math.max(0, ...items.map((item) => item.display_order)) + 1,
      is_active: true,
      seeded: false,
    };
    setItems([...items, attribute]);
    setNewName("");
    setNewDescription("");
    await persist(attribute);
  }

  async function reset() {
    if (!window.confirm("Replace the rubric with the research-seeded attribute list? Custom attributes will be removed.")) return;
    setBusy(true);
    try {
      const rows = await resetEnduranceRubric();
      setItems(rows);
      setEditing(null);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !items) return <p className="rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>;
  if (!items) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading endurance rubric…
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <CardTitle className="text-base">Research-seeded attributes</CardTitle>
              <CardDescription>{ENDURANCE_RESEARCH_NOTE}</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => void reset()} disabled={busy}>
              <RotateCcw /> Reset defaults
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
            {ENDURANCE_CATEGORY_ORDER.map((category) => (
              <span key={category} className="rounded-full border px-2 py-0.5">
                {ENDURANCE_CATEGORIES[category].label}: {items.filter((item) => item.category === category).length}
              </span>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Auto attributes fill from the video motion pass. Assisted attributes use video as a starting point. Manual
            attributes need a test or an observation you record yourself.
          </p>
        </CardContent>
      </Card>

      {error && <p className="rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-xs text-bad">{error}</p>}

      <ol className="divide-y rounded-xl border bg-card">
        {items.map((attribute, index) => (
          <li key={attribute.id} className="px-4 py-3">
            {editing === attribute.id ? (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveEdit(attribute);
                }}
                onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
              >
                <div className="flex flex-wrap gap-2">
                  <Input
                    autoFocus
                    value={draft.name}
                    maxLength={80}
                    className="sm:w-64"
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                  <select
                    className={SELECT_CLASS}
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value as EnduranceCategory })}
                    aria-label="Category"
                  >
                    {ENDURANCE_CATEGORY_ORDER.map((category) => (
                      <option key={category} value={category}>
                        {ENDURANCE_CATEGORIES[category].label}
                      </option>
                    ))}
                  </select>
                  <select
                    className={SELECT_CLASS}
                    value={draft.mode}
                    onChange={(e) => setDraft({ ...draft, mode: e.target.value as EnduranceMode })}
                    aria-label="Analysis mode"
                  >
                    {(Object.keys(ENDURANCE_MODES) as EnduranceMode[])
                      .filter((mode) => mode !== "auto" || attribute.metric !== null)
                      .map((mode) => (
                        <option key={mode} value={mode}>
                          {ENDURANCE_MODES[mode].label}
                        </option>
                      ))}
                  </select>
                </div>
                <Input
                  value={draft.description}
                  maxLength={300}
                  placeholder="What this attribute captures"
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
                <div className="flex gap-1">
                  <Button type="submit" size="sm" disabled={!draft.name.trim() || busy}>
                    <Check /> Save
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                    <X /> Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex items-start gap-3">
                <span className="w-5 pt-0.5 text-right font-mono text-xs text-muted-foreground">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 font-medium">
                    {attribute.name}
                    <Badge variant="outline" className="px-1.5 py-0 text-[9px] font-normal">
                      {ENDURANCE_CATEGORIES[attribute.category].label}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={cn(
                        "px-1.5 py-0 text-[9px] font-normal",
                        attribute.mode === "auto" && "border-brand/50 text-brand",
                      )}
                    >
                      {ENDURANCE_MODES[attribute.mode].label}
                    </Badge>
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{attribute.description}</p>
                  <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">Why: {attribute.evidence}</p>
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-1">
                  {busy && <Loader2 className="mt-1 size-4 animate-spin text-muted-foreground" />}
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Move up"
                    disabled={index === 0 || busy}
                    onClick={() => move(index, "up")}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Move down"
                    disabled={index === items.length - 1 || busy}
                    onClick={() => move(index, "down")}
                  >
                    <ArrowDown />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={() => startEdit(attribute)}>
                    <Pencil />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Delete"
                    className="hover:text-bad"
                    onClick={() => void remove(attribute)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
        {items.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">No attributes. Add one below.</li>}
      </ol>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Add an attribute</CardTitle>
          <CardDescription>Custom attributes are rated by hand; automatic metrics stay on the seeded list.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-2" onSubmit={add}>
            <div className="flex flex-wrap gap-2">
              <Input
                value={newName}
                maxLength={80}
                placeholder="Attribute name"
                className="sm:w-64"
                onChange={(e) => setNewName(e.target.value)}
              />
              <select
                className={SELECT_CLASS}
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as EnduranceCategory)}
                aria-label="Category for new attribute"
              >
                {ENDURANCE_CATEGORY_ORDER.map((category) => (
                  <option key={category} value={category}>
                    {ENDURANCE_CATEGORIES[category].label}
                  </option>
                ))}
              </select>
              <select
                className={SELECT_CLASS}
                value={newMode}
                onChange={(e) => setNewMode(e.target.value as EnduranceMode)}
                aria-label="Mode for new attribute"
              >
                <option value="assisted">Assisted</option>
                <option value="manual">Manual</option>
              </select>
            </div>
            <Input
              value={newDescription}
              maxLength={300}
              placeholder="What it captures (optional)"
              onChange={(e) => setNewDescription(e.target.value)}
            />
            <Button type="submit" size="sm" disabled={!newName.trim() || busy}>
              <Plus /> Add attribute
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}