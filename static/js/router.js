// Tiny cross-module switchboard so views can talk without importing each other.
export const router = {
  current: 'trips',
  go: () => {},        // set by app.js
  hooks: {},           // editPlace(id), etc., set by views
};
