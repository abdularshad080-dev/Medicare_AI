export function notFound(req, res) {
  res.status(404).json({ error: 'Not found' });
}

// Express knows this is an error handler because it has four parameters.
export function errorHandler(error, req, res, next) {
  const status = error.status ?? 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong' : error.message });
}
