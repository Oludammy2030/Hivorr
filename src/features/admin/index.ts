/**
 * Administration (`admin`) feature boundary.
 *
 * Privileged administrative screens belong to the Control portal under
 * `apps/control`, not the main bundle. This boundary exists so the frontend
 * module map matches ARCHITECTURE.md §8.3 and §14.1; it exports nothing in the
 * main application.
 */
export {}
