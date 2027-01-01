/**
 * The `$parked` variable a door's jqs read beside their own input, as a jq editor describes it:
 * a hand mirror of the contract's PARKED variable.
 */
export const PARKED_VARIABLE = {
  name: 'parked',
  blurb:
    "The run's currently parked interactions on the door's subject, the entries list_parked() carries — each with its id and status; an asking one also with its to, asked_by, question and answer-format fields, a finished one with its result, a failed one with its error; a running one may carry its id and status alone.",
  keys: [],
  sample: [
    {
      id: 'i-42',
      status: 'asking',
      to: 'caller',
      asked_by: ['main'],
      question: 'proceed?',
      answer_format: 'confirm',
    },
  ],
};
