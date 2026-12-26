// The scheduled half of the ops assistant (specs/09 §9): the suggestion shown on an exception and on a support case, the
// month's token count on /admin/assistant, and the email every admin gets once when 80% of the month is used.
export const assistantOps = {
  suggestion: {
    title: "Assistant's suggestion", note: "Written by a model from our own records, without the customer's details. Check it against the item before you act.",
    written: "Written {time}", stale: "The item has changed since this was written.",
    apply: "Apply", applyHint: "Opens the step so you can give your reason. Nothing is sent until you confirm.", applied: "This step has been carried out.",
    dismiss: "Dismiss", dismissed: "Suggestion dismissed",
  },
  budget: {
    failed: "This month's count did not load. Reload the page to try again.",
    title: "This month's use", used: "{used} of {budget} tokens", share: "{percent}% used",
    state: { OK: "Within the allowance", WARNED: "Past 80%", STOPPED: "Allowance used up" },
    warned: "Every admin was emailed once when 80% was reached.",
    stopped: "No new suggestions are written until the month ends. Questions on this page still work. To allow more, raise {name} for the API and the worker.",
    written: "{quantity, plural, one {# suggestion written} other {# suggestions written}}", dismissed: "{quantity, plural, one {# dismissed} other {# dismissed}}",
    hint: "Questions here and suggestions on exceptions count together. Months are counted in UTC.",
  },
  suggests: {
    title: "Suggestions on exceptions",
    body: "Every 5 minutes it reads open exceptions and writes a suggestion for the person handling each one. It can read the item, its order without the customer, the restaurant's state and our own figures for each provider.",
    cannot: "It has nothing that writes: it cannot refund, cancel, dispatch, message anyone or change a switch. A person presses every button.",
    record: "Each suggestion is kept in the run log with its tokens and whether it was dismissed.",
  },
  mail: {
    admin_assistant_budget: {
      subject: "DJL Order: the assistant has used {scope}% of this month's tokens",
      body: "The ops assistant has used {scope}% of the tokens allowed for {key}. Questions on the assistant page and suggestions on exceptions count together.\n\nAt 100% it stops writing suggestions until the month ends. Questions still work.\n\nTo allow more, raise OPS_ASSISTANT_MONTHLY_TOKENS for the API and the worker. The assistant page in the console shows the count.",
    },
  },
} as const;
