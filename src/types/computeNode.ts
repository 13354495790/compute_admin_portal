export interface PoolOption {
  pool_code: string;
  pool_name: string;
}

export interface ComputeNode {
  id: number;
  name: string;
  private_ip: string;
  pool_code: string;
  pool_name?: string;
  device_type: number;
  cpu_vendor: number;
  trusted_types: number[];
  tee_types: number[];
}

export type ComputeNodePayload = Omit<ComputeNode, 'id' | 'pool_name'>;

export interface ComputeNodeFilters {
  name?: string;
  pool_code?: string;
  device_type?: number;
}

export const deviceTypeLabels: Record<number, string> = {
  1: '服务器',
  2: '一体机',
  3: '边缘设备',
};

export const cpuVendorLabels: Record<number, string> = {
  1: '鲲鹏',
  2: '海光',
  3: '因特尔',
};

export const trustedTypeLabels: Record<number, string> = {
  1: '硬件可信根',
  2: '可信启动',
  3: '远程证明',
};

export const teeTypeLabels: Record<number, string> = {
  11: 'TDX',
  21: 'CSV',
  22: 'DCU',
  31: 'VirtCCA',
};

export const cpuVendorAllowedTeeTypes: Record<number, number[]> = {
  1: [31],
  2: [21, 22],
  3: [11],
};
