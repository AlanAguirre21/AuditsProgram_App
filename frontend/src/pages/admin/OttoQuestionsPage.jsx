import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { errorMessage } from '../../api/client.js';
import { ottoApi } from '../../api/otto.api.js';
import PageHeader from '../../components/PageHeader.jsx';
import Alert from '../../components/ui/Alert.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import { FullPageSpinner } from '../../components/ui/Spinner.jsx';
import Table from '../../components/ui/Table.jsx';
import Tabs from '../../components/ui/Tabs.jsx';
import { qk } from '../../constants/queryKeys.js';
import { ROUTE_NAMES } from '../../content/ayuda.js';
import { formatDateTime } from '../../utils/dates.js';

const RESULT = {
  no_match: ['warning', 'Sin respuesta'],
  none_of_suggestions: ['neutral', 'Ninguna sugerencia sirvió'],
  wrong_answer: ['danger', 'Respuesta equivocada'],
};

/** Questions OTTO could not answer (anonymous). Repeated ones become new FAQs in content/ayuda.js. */
export default function OttoQuestionsPage() {
  const qc = useQueryClient();
  const [state, setState] = useState('pending');
  const [page, setPage] = useState(1);
  const params = { state, page, limit: 50 };
  const { data, isLoading, error } = useQuery({ queryKey: qk.ottoQuestions(params), queryFn: () => ottoApi.list(params), placeholderData: keepPreviousData });
  const review = useMutation({
    mutationFn: ({ id, reviewed }) => ottoApi.review(id, reviewed),
    onSettled: () => qc.invalidateQueries({ queryKey: ['otto-questions'] }),
  });
  const pending = data?.meta?.pending;

  const columns = [
    {
      key: 'text',
      header: 'Qué escribió',
      render: (q) => (
        <div className="max-w-md space-y-0.5 break-words">
          <p className="font-medium">“{q.text}”</p>
          {q.suggestions?.length > 0 && <p className="text-xs text-text-muted">OTTO ofreció: {q.suggestions.join(' · ')}</p>}
        </div>
      ),
    },
    {
      key: 'result',
      header: 'Qué pasó',
      render: (q) => {
        const [tone, label] = RESULT[q.result] ?? ['neutral', q.result];
        return <Badge tone={tone}>{label}</Badge>;
      },
    },
    { key: 'route', header: 'Pantalla', className: 'text-xs whitespace-nowrap', render: (q) => ROUTE_NAMES[q.route] ?? (q.route || '—') },
    { key: 'createdAt', header: 'Fecha', className: 'text-xs whitespace-nowrap', render: (q) => formatDateTime(q.createdAt) },
    {
      key: 'a',
      header: '',
      className: 'text-right',
      render: (q) => (
        <div className="space-y-1">
          <Button size="sm" variant={q.reviewed ? 'ghost' : 'primary'} onClick={() => review.mutate({ id: q._id, reviewed: !q.reviewed })} loading={review.isPending && review.variables?.id === q._id}>
            {q.reviewed ? 'Reabrir' : 'Marcar revisada'}
          </Button>
          {q.reviewed && q.reviewedBy?.name && <p className="text-[11px] text-text-muted">Revisó {q.reviewedBy.name}</p>}
        </div>
      ),
    },
  ];

  const tabs = [
    { value: 'pending', label: 'Pendientes', count: pending },
    { value: 'reviewed', label: 'Revisadas' },
    { value: 'all', label: 'Todas' },
  ];

  return (
    <>
      <PageHeader title="Preguntas a OTTO" subtitle="Lo que los usuarios le preguntaron al robot asistente y no supo responder" />
      <div data-tour="otto-aviso">
        <Alert tone="info" className="mb-4">
          Es anónimo: no se guarda quién preguntó, y los números de 4 o más dígitos y los correos se ocultan. Se borra solo a los 180 días. Si una pregunta se repite, pide que se agregue como pregunta frecuente de OTTO.
        </Alert>
      </div>
      <div className="mb-4" data-tour="otto-pestanas">
        <Tabs
          tabs={tabs}
          value={state}
          onChange={(v) => {
            setState(v);
            setPage(1);
          }}
        />
      </div>
      {review.error && <Alert tone="danger" className="mb-4">{errorMessage(review.error)}</Alert>}
      <Card bodyClassName="p-2" tour="otto-tabla">
        {isLoading && <FullPageSpinner />}
        {error && <Alert tone="danger">{errorMessage(error)}</Alert>}
        {data && (
          <Table
            columns={columns}
            rows={data.items}
            empty={<EmptyState title={state === 'pending' ? 'Sin preguntas pendientes' : 'Sin preguntas'} message="Aparecen cuando OTTO no encuentra respuesta o el usuario dice que no era su pregunta." />}
          />
        )}
        {data && data.meta.totalPages > 1 && (
          <div className="flex items-center justify-end gap-2 p-2 text-xs text-text-muted">
            <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
            <span>
              Página {data.meta.page} de {data.meta.totalPages}
            </span>
            <Button size="sm" disabled={page >= data.meta.totalPages} onClick={() => setPage(page + 1)}>Siguiente</Button>
          </div>
        )}
      </Card>
    </>
  );
}
