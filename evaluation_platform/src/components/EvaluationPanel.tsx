import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

// Components
import EvaluationRatingQuestion from '@/components/EvaluationRatingQuestion';
import EvaluationFreeResponseQuestion from '@/components/EvaluationFreeResponseQuestion';

// Utils
import type { ResultsPostParameters } from '@server/routes/evalResults';


const options = ["Worse than the human artifact", "Equal to the human artifact", "Better than the human artifact"]

type EvaluationPanelProps = {
  userId: string,
  comparisonId: string
}

export default function EvaluationPanel(props: EvaluationPanelProps) {
  const [explanation, setExplanation] = useState('');
  const [selectedOption, setSelectedOption] = useState<number | null>(null);

  const navigate = useNavigate();

  async function submitEvaluation() {
    if (selectedOption === null || !explanation) return;

    const res = await fetch('/api/eval-results', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: props.userId,
        comparisonId: props.comparisonId,
        explanation,
        rating: selectedOption === 0 ? 'worse' : selectedOption === 1 ? 'equal' : 'better'
      } satisfies ResultsPostParameters)
    });

    // TODO: error handling?

    navigate('/');
  }

  return (
    <div className="px-16">
      <h2 className="font-bold text-2xl mb-4" id="evaluation">
        Evaluation
      </h2>

      <EvaluationRatingQuestion
        id={0}
        question="How does the AI artifact compare to the human artifact for completing the task specified in the brief?"
        options={options}
        selected={selectedOption}
        setSelected={setSelectedOption}
      />
      <EvaluationFreeResponseQuestion
        id={1}
        question="Please briefly explain your rating:"
        value={explanation}
        setValue={setExplanation}
      />

      <button
        type="button"
        className="bg-theme hover:bg-theme-hover disabled:hover:bg-theme cursor-pointer disabled:cursor-auto transition duration-150 text-white px-4 py-2 rounded shadow-md shadow-theme disabled:opacity-50"
        disabled={selectedOption === null || !explanation}
        onClick={submitEvaluation}
      >
        Submit evaluation
      </button>
    </div>
  )
}
