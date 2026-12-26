import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronLeft, faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { t } from '../../i18n';

/** API a bay 100 liy pa paj. */
export const Pager = ({ page, setPage, count }) => (page > 1 || count === 100) && (
  <p className="flex items-center justify-center gap-3">
    <button className="btn-small" disabled={page === 1} onClick={() => setPage(page - 1)}><FontAwesomeIcon icon={faChevronLeft} />{t.common.prev}</button>
    <span>{page}</span>
    <button className="btn-small" disabled={count < 100} onClick={() => setPage(page + 1)}>{t.common.next}<FontAwesomeIcon icon={faChevronRight} /></button>
  </p>
);
