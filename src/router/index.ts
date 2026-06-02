import { createRouter, createWebHistory } from 'vue-router';

import ComputeNodePage from '@/pages/ComputeNodePage.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'compute-nodes',
      component: ComputeNodePage,
    },
  ],
});

export default router;
