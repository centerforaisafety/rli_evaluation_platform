import Markdown from '@/components/Markdown';
import type { EvaluatorNote } from '@server/utils/evaluatorNotes';

type EvaluatorNotesProps = {
  note: EvaluatorNote;
};

export default function EvaluatorNotes(props: EvaluatorNotesProps) {
  const { note } = props;
  const hasLinks = Boolean(note.links && note.links.length);

  // displays evaluator guidance inline so it is always visible above the brief
  return (
    <section
      aria-label={note.title ?? 'Evaluator notes'}
      className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 shadow-sm"
    >
      <header className="text-sm font-semibold text-amber-900">
        {note.title ?? 'Evaluator Notes'}
      </header>

      <div className="mt-2 max-h-48 overflow-y-auto pr-1 text-sm text-amber-900/90">
        <Markdown className="text-sm leading-relaxed">
          {note.body}
        </Markdown>
      </div>

      {hasLinks ? (
        <ul className="mt-3 space-y-2 text-sm">
          {note.links!.map((link) => (
            <li key={`${link.label}-${link.url}`}>
              <a
                href={link.url}
                target="_blank"
                rel="noreferrer noopener"
                className="text-amber-900 underline-offset-2 hover:underline"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
