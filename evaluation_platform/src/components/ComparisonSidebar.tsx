export default function ComparisonSidebar() {
  return (
    <aside className="w-72 bg-neutral-100 flex-none px-6 py-10 border-r border-black/10 h-screen sticky top-0">
      <h1 className="font-bold text-lg mb-3">
        ai_artifact vs human_artifact
      </h1>
      <div className="mb-6 opacity-50 text-sm">
        <h3>Project: KC78</h3>
        <h3>ID: 153f1cdfcb59</h3>
      </div>

      <ul className="flex flex-col gap-1">
        <li><a>Brief</a></li>
        <li><a>Comparison</a></li>
        <li><a href="#evaluation">Evaluation</a></li>
      </ul>
    </aside>
  )
}
