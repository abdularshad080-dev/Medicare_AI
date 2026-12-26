import { httpError } from '../lib/httpError.js';

export const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const issue = result.error.issues[0];
    return next(httpError(400, `${issue.path.join('.') || 'body'}: ${issue.message}`));
  }
  req.body = result.data; // only known, cleaned fields continue
  next();
};
