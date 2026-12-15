-- Upgrade only the untouched public QR questionnaire. Keep both rating keys,
-- the form ID, session links and every previous reply. The reporting code also
-- reads the old combined comment from replies submitted before this change.
with defaults as (
  select $fields$[
    {"type":"text","quickReview":"name","label":"Your first name or nickname (optional)","help":"The team can see your name with your answers. Leave this blank if you prefer."},
    {"type":"select","quickReview":"mood","label":"How was today?","required":true,"options":["Loved it","Liked it","It was OK","Not for me"]},
    {"type":"select","quickReview":"choice","label":"Did you feel included?","options":["Yes","Sometimes","No"]},
    {"type":"select","quickReview":"outcome","label":"What did today help you do most?","options":["Try something new","Learn a skill","Feel more confident","Make friends","Get active","Feel happier","Something else","Nothing this time"]},
    {"type":"select","quickReview":"choice","label":"Would you come again?","options":["Yes","Maybe","No"]},
    {"type":"textarea","quickReview":"comment","label":"What was the best part?"},
    {"type":"textarea","quickReview":"comment","label":"What should we change or try next time?"}
  ]$fields$::jsonb as questions
)
update public.org_forms f
set description = 'Tell us how today went and help us plan next time. You can leave your name blank.',
    fields = (
      select jsonb_agg(question || jsonb_build_object('id', case question->>'label'
        when 'How was today?' then f.fields->0->>'id'
        when 'Would you come again?' then f.fields->1->>'id'
        else 'quick_' || position_index::text
      end) order by position_index)
      from jsonb_array_elements(defaults.questions) with ordinality as q(question, position_index)
    )
from defaults
where f.purpose = 'Quick review'
  and f.name = 'Quick review'
  and f.visibility = 'public'
  and f.status = 'active'
  and coalesce(f.creates_record, 'none') = 'none'
  and coalesce(f.intro_text, '') = ''
  and f.description = 'Three quick taps on how today went. No sign-in, no names needed.'
  and f.fields = jsonb_build_array(
    '{"type":"select","label":"How was today?","required":true,"options":["Loved it","Liked it","It was OK","Not for me"]}'::jsonb
      || jsonb_build_object('id', f.fields->0->>'id'),
    '{"type":"select","label":"Would you come again?","options":["Yes","Maybe","No"]}'::jsonb
      || jsonb_build_object('id', f.fields->1->>'id'),
    '{"type":"textarea","label":"The best bit, or one thing to change (optional)"}'::jsonb
      || jsonb_build_object('id', f.fields->2->>'id')
  );
