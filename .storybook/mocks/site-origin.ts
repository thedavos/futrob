// Storybook has no Start server request. Resolve assets against the preview origin.
export const getSiteOrigin = () => window.location.origin;
