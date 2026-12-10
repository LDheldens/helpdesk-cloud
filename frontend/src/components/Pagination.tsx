import type { Paginated } from '../api/types';

interface PaginationProps {
  meta: Paginated<unknown>['meta'];
  onPage: (page: number) => void;
}

export function Pagination({ meta, onPage }: PaginationProps) {
  if (meta.totalPages <= 1) {
    return <p className="muted">{meta.total} resultado(s)</p>;
  }
  return (
    <nav className="pagination" aria-label="Paginación">
      <button type="button" className="secondary" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
        Anterior
      </button>
      <span>
        Página {meta.page} de {meta.totalPages} · {meta.total} resultado(s)
      </span>
      <button
        type="button"
        className="secondary"
        disabled={meta.page >= meta.totalPages}
        onClick={() => onPage(meta.page + 1)}
      >
        Siguiente
      </button>
    </nav>
  );
}
