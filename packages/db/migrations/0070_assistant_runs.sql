-- 0070_assistant_runs: hand-written. 09 §9: the run log of the ops assistant, in the table 01 §3.3 has had for it since
-- 0008 (ai_ops_runs, never written until now). One row per request to the model: a scheduled suggestion for one
-- exception (SCHEDULED) or one question on /admin/assistant (ASK). It holds ids, sizes and a suggestion's words; never
-- a customer, a question or an answer. The month's token budget is counted from these rows.
-- Row-level security is the one of 0009: no policy and no grant for app_rw (the api's and the mcp's own role), so only
-- app_system (the worker, and admin services after their role check) reaches a row. A run is a record: it is finished,
-- offered, applied or dismissed, and never removed.
-- Forward-only.

ALTER TABLE ai_ops_runs
  ADD COLUMN exception_id  uuid REFERENCES order_exceptions(id),             -- SCHEDULED: the item the suggestion is for
  ADD COLUMN outcome       text NOT NULL DEFAULT 'PENDING'
    CHECK (outcome IN ('PENDING','SUGGESTED','ANSWERED','NOTHING','DECLINED','CUT_SHORT','FAILED','UNKNOWN')),
  ADD COLUMN input_tokens  integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  ADD COLUMN output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  ADD COLUMN finished_at   timestamptz,
  ADD COLUMN dismissed_by  uuid REFERENCES users(id),
  ADD COLUMN dismissed_at  timestamptz,
  ADD CONSTRAINT ai_ops_runs_trigger_check CHECK (trigger IN ('SCHEDULED','ASK')),
  ADD CONSTRAINT ai_ops_runs_refs_check CHECK (jsonb_typeof(input_refs) = 'object'),
  ADD CONSTRAINT ai_ops_runs_model_check CHECK (char_length(model) BETWEEN 1 AND 80 AND char_length(prompt_version) BETWEEN 1 AND 40),
  -- Words are kept only for a suggestion about an exception. What an ADMIN asked and what was answered has no column to go in.
  ADD CONSTRAINT ai_ops_runs_suggestion_check CHECK (
    (outcome = 'SUGGESTED') = (suggestion IS NOT NULL) AND (suggestion IS NULL OR (trigger = 'SCHEDULED' AND char_length(suggestion) BETWEEN 1 AND 2000))),
  ADD CONSTRAINT ai_ops_runs_scheduled_check CHECK ((trigger = 'SCHEDULED') = (exception_id IS NOT NULL)),
  ADD CONSTRAINT ai_ops_runs_finished_check CHECK ((outcome = 'PENDING') = (finished_at IS NULL)),
  ADD CONSTRAINT ai_ops_runs_dismissed_check CHECK ((dismissed_by IS NULL) = (dismissed_at IS NULL) AND (dismissed_by IS NULL OR suggestion IS NOT NULL)),
  -- "Apply" is one of the steps a person already has on the exception sheet (09 §4), carried out by that person. There is
  -- no value here for a capture, a void, a refund, a message or a switch: the "never" list of 09 §9 cannot be written down.
  ADD CONSTRAINT ai_ops_runs_action_check CHECK (action IS NULL OR (suggestion IS NOT NULL AND action IN ('requery_payment','mark_pos_confirmed','redispatch','requery_delivery'))),
  ADD CONSTRAINT ai_ops_runs_action_status_check CHECK (
    CASE WHEN action IS NULL THEN action_status IS NULL AND approved_by IS NULL
         WHEN action_status = 'OFFERED' THEN approved_by IS NULL
         ELSE action_status = 'APPLIED' AND approved_by IS NOT NULL END);

-- One request at a time per exception: the row is written before anything is sent, so two workers cannot both ask.
CREATE UNIQUE INDEX ai_ops_runs_one_pending ON ai_ops_runs (exception_id) WHERE outcome = 'PENDING';
CREATE INDEX ai_ops_runs_exception ON ai_ops_runs (exception_id, created_at DESC) WHERE exception_id IS NOT NULL;
CREATE INDEX ai_ops_runs_created ON ai_ops_runs (created_at);                  -- the month's count

REVOKE ALL ON ai_ops_runs FROM PUBLIC, app_rw, app_catalog_ro;
REVOKE DELETE, TRUNCATE ON ai_ops_runs FROM app_system;
