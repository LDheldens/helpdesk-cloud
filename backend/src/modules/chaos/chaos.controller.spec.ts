import { BadRequestException } from '@nestjs/common';
import { parseCpuSeconds } from './chaos.controller';

describe('parseCpuSeconds', () => {
  it('defaults to 30 seconds and accepts the bounds', () => {
    expect(parseCpuSeconds(undefined)).toBe(30);
    expect(parseCpuSeconds('1')).toBe(1);
    expect(parseCpuSeconds('120')).toBe(120);
  });

  it.each(['0', '121', '2.5', 'abc', '', '-3'])('rejects %p', (value) => {
    expect(() => parseCpuSeconds(value)).toThrow(BadRequestException);
  });
});
