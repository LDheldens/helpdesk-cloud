export function ErrorMessage({ error }: { error: unknown }) {
  if (!error) return null;
  const text = error instanceof Error ? error.message : 'Ha ocurrido un error inesperado.';
  return (
    <p role="alert" className="alert">
      {text}
    </p>
  );
}
