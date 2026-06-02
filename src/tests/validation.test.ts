import { describe, expect, it } from 'vitest';

import { validateCpuTeeCombination, validateNode } from '@/utils/validation';

const pools = [{ pool_code: 'POOL_BJ_A', pool_name: '北京资源池A' }];

describe('validation utils', () => {
  it('should validate cpu vendor tee linkage rules', () => {
    expect(validateCpuTeeCombination(1, [31])).toEqual([]);
    expect(validateCpuTeeCombination(1, [11])).toEqual(['当前CPU厂商不支持所选机密类型']);
  });

  it('should validate node payload', () => {
    const pass = validateNode(
      {
        name: '节点A',
        private_ip: '10.10.10.10',
        pool_code: 'POOL_BJ_A',
        device_type: 1,
        cpu_vendor: 3,
        trusted_types: [1],
        tee_types: [11],
      },
      pools,
    );

    const fail = validateNode(
      {
        name: '节点B',
        private_ip: '10.10.10.999',
        pool_code: 'POOL_BJ_A',
        device_type: 1,
        cpu_vendor: 3,
        trusted_types: [1],
        tee_types: [31],
      },
      pools,
    );

    expect(pass.success).toBe(true);
    expect(fail.success).toBe(false);
  });
});
