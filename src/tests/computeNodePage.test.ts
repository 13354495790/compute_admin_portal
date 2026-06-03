// @vitest-environment jsdom
import { createPinia } from 'pinia';
import { nextTick } from 'vue';
import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';

import { fallbackPoolList } from '@/api/fallbackData';
import ComputeNodePage from '@/pages/ComputeNodePage.vue';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(condition: () => boolean, timeout = 4000) {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeout) {
      throw new Error('Timed out waiting for condition.');
    }
    await wait(50);
    await nextTick();
  }
}

describe('ComputeNodePage', () => {
  it('renders fallback pools and empty state when server is inaccessible', async () => {
    const pinia = createPinia();
    const wrapper = mount(ComputeNodePage, {
      global: {
        plugins: [pinia],
      },
    });

    const getPoolSelect = () =>
      wrapper
        .findAll('select')
        .find((select) => select.findAll('option').some((option) => option.text() === '所属资源池'));

    await waitFor(() => Boolean(getPoolSelect()));

    await waitFor(() => {
      const optionTexts =
        getPoolSelect()
          ?.findAll('option')
          .map((option) => option.text()) ?? [];
      return fallbackPoolList.every((pool) => optionTexts.includes(pool.pool_name));
    });

    const optionTexts =
      getPoolSelect()
        ?.findAll('option')
        .map((option) => option.text()) ?? [];

    fallbackPoolList.forEach((pool) => {
      expect(optionTexts).toContain(pool.pool_name);
    });

    expect(wrapper.text()).toContain('暂无数据');
  });
});
