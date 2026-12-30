import * as React from 'react';

/**
 * For a form that is longer than the screen: the button is always in reach, so what is missing can be out of view, and the press looks like it did nothing.
 * Put `form` on the form and call `showError` when it cannot be sent. The first wrong field then comes into view and takes the focus.
 * An error that belongs to no field needs `data-form-error`: it only comes into view.
 */
export function useFormErrors() {
  const form = React.useRef<HTMLFormElement>(null);
  const [tries, setTries] = React.useState(0);
  const showError = React.useCallback(() => setTries((n) => n + 1), []);
  // After the render, because the error is not on the page before that.
  React.useEffect(() => {
    if (!tries) return;
    const field = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    field?.focus({ preventScroll: true });
    (field ?? form.current?.querySelector('[data-form-error]'))?.scrollIntoView({ block: 'center' });
  }, [tries]);
  return { form, showError };
}
