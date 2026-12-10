// The public form endpoint returns fields but omits the internal purpose.
// Keep the presentation hint on each question so other surveys stay unchanged.
export const QUICK_PURPOSE = 'Quick review'
export const QUICK_TEMPLATE = {
  name: QUICK_PURPOSE,
  desc: 'Tell us how today went and help us plan next time. You can leave your name blank.',
  fields: [
    {
      type: 'text', quickReview: 'name', label: 'Your first name or nickname (optional)',
      help: 'The team can see your name with your answers. Leave this blank if you prefer.',
    },
    {
      type: 'select', quickReview: 'mood', label: 'How was today?', required: true,
      options: ['Loved it', 'Liked it', 'It was OK', 'Not for me'],
    },
    {
      type: 'select', quickReview: 'choice', label: 'Did you feel included?',
      options: ['Yes', 'Sometimes', 'No'],
    },
    {
      type: 'select', quickReview: 'outcome', label: 'What did today help you do most?',
      options: ['Try something new', 'Learn a skill', 'Feel more confident', 'Make friends', 'Get active', 'Feel happier', 'Something else', 'Nothing this time'],
    },
    {
      type: 'select', quickReview: 'choice', label: 'Would you come again?',
      options: ['Yes', 'Maybe', 'No'],
    },
    { type: 'textarea', quickReview: 'comment', label: 'What was the best part?' },
    { type: 'textarea', quickReview: 'comment', label: 'What should we change or try next time?' },
  ],
}

// Answers are keyed by the original question wording. Retain the former
// combined prompt for reporting without asking it again or rewriting replies.
const previousComment = 'The best bit, or one thing to change (optional)'
export function reviewFields(form) {
  const fields = Array.isArray(form?.fields) ? form.fields : []
  if (form?.purpose !== QUICK_PURPOSE || fields.some(f => f.label === previousComment)) return fields
  return [...fields, { type: 'textarea', label: previousComment }]
}
