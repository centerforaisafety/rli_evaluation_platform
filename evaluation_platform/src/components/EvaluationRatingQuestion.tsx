type EvaluationQuestionProps = {
  id: number,
  question: string,
  options: string[],
  selected: number | null,
  setSelected: (id: number) => void,
}

export default function EvaluationRatingQuestion(props: EvaluationQuestionProps) {
  return (
    <div className="my-8">
      <p className="mb-3">
        {props.question}
      </p>

      <div className="flex bg-neutral-100 p-6">
        {props.options.map((option, i) => (
          <EvaluationOption
            id={i}
            questionId={props.id}
            selected={props.selected}
            setSelected={props.setSelected}
            label={option}
            key={option + i}
          />
        ))}
      </div>
    </div>
  )
}

type EvaluationOptionProps = {
  label: string,
  id: number,
  selected: number | null,
  setSelected: (id: number) => void,
  questionId: number
}
function EvaluationOption(props: EvaluationOptionProps) {
  // Create unique ID using question ID and option index
  const id = `q${props.questionId}_opt${props.id}`;

  return (
    <div className="w-full flex flex-col items-center gap-2">
      <input
        type="radio"
        className="size-6 accent-theme"
        name={`question_${props.questionId}`}
        id={id}
        checked={props.selected === props.id}
        onChange={(e) => e.currentTarget.checked && props.setSelected(props.id)}
      />
      <label
        className="text-xs opacity-80"
        htmlFor={id}
      >
        {props.label}
      </label>
    </div>
  )
}
