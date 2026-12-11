import { api, unwrap } from './client.js';

/** OTTO's log of unanswered questions (anonymous; the admin list answers 404 to non-admins). */
export const ottoApi = {
  logQuestion: (body) => api.post('/otto/questions', body),
  list: (params) => api.get('/otto/admin/questions', { params }).then((res) => ({ items: res.data.data, meta: res.data.meta })),
  review: (id, reviewed) => api.post(`/otto/admin/questions/${id}/review`, { reviewed }).then(unwrap),
};
