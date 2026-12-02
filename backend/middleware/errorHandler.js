module.exports = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  res.status(status).json({
    success: false,
    message: status === 500 ? "An unexpected server error occurred" : err.message,
    ...(err.details ? { details: err.details } : {})
  });
  if (status === 500) console.error(err);
};
