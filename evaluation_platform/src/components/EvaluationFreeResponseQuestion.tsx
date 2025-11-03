type EvaluationFreeResponseQuestionProps = {
  id: number,
  question: string,
  value: string,
  setValue: (c: string) => void,
}

export default function EvaluationFreeResponseQuestion(props: EvaluationFreeResponseQuestionProps) {
  return (
    <div className="my-8">
      <p className="mb-3">
        {props.question}
      </p>

      <textarea
        className="w-full border border-black/20 rounded px-5 py-3"
        placeholder="Enter your response here"
        value={props.value}
        onChange={(e) => props.setValue(e.target.value)}
      />
    </div>
  )
}
