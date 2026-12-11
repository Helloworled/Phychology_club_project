/**
 * Wrap an async route handler so rejected promises reach Express's error
 * middleware instead of becoming unhandled rejections.
 */
export function asyncHandler(fn) {
  return function asyncRoute(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
