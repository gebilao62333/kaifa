jest.mock('../../../src/models', () => {
  const model = () => ({
    findAll: jest.fn(), findByPk: jest.fn(), findOne: jest.fn(), findAndCountAll: jest.fn(),
    create: jest.fn(), update: jest.fn(), destroy: jest.fn(), increment: jest.fn(), decrement: jest.fn(), count: jest.fn()
  });
  return {
    User: model(), Gift: model(), GiftLog: model(), GiftBag: model(),
    RedPacket: model(), RedPacketLog: model(), Withdraw: model()
  };
});
jest.mock('../../../src/config/mysql', () => ({ transaction: jest.fn(), literal: jest.fn((s) => s) }));

const giftService = require('../../../src/services/giftService');
const { RedPacket, RedPacketLog } = require('../../../src/models');
const sequelize = require('../../../src/config/mysql');

const txn = () => ({
  commit: jest.fn().mockResolvedValue(true),
  rollback: jest.fn().mockResolvedValue(true),
  finished: false,
  LOCK: { UPDATE: 'UPDATE' }
});

const packetRow = (overrides = {}) => ({
  id: 9,
  packet_no: 'PK202610220001',
  sender_id: 1,
  sender_nickname: '发送人',
  type: 1,
  total_num: 2,
  total_amount: 2,
  remain_num: 0,
  remain_amount: 0,
  expire_time: 1790000000,
  status: 1,
  create_time: 1790000000,
  destroy: jest.fn().mockResolvedValue(true),
  ...overrides
});

describe('Service - GiftService 管理端红包记录', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sequelize.transaction.mockResolvedValue(txn());
  });

  describe('listRedPackets', () => {
    it('filters and maps claiming progress', async () => {
      RedPacket.findAndCountAll.mockResolvedValue({ count: 1, rows: [packetRow()] });

      const result = await giftService.listRedPackets({
        page: 1, pageSize: 20, senderId: '1', status: '1', packetNo: 'PK202610220001'
      });

      expect(RedPacket.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({
        where: { sender_id: 1, status: 1, packet_no: 'PK202610220001' },
        offset: 0,
        limit: 20
      }));
      expect(result.list[0]).toMatchObject({
        id: 9,
        packetNo: 'PK202610220001',
        type: 'lucky',
        claimedNum: 2,
        claimedAmount: 2,
        status: 1
      });
      expect(result.pagination).toMatchObject({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
    });

    it('ignores invalid filters instead of throwing', async () => {
      RedPacket.findAndCountAll.mockResolvedValue({ count: 0, rows: [] });

      const result = await giftService.listRedPackets({ senderId: 'abc', status: '', packetNo: '  ' });

      expect(RedPacket.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
      expect(result.list).toEqual([]);
    });
  });

  describe('getRedPacketDetail', () => {
    it('returns claims ordered by create_time', async () => {
      RedPacket.findByPk.mockResolvedValue(packetRow());
      RedPacketLog.findAll.mockResolvedValue([
        { id: 1, user_id: 2, user_nickname: '甲', amount: '0.80', create_time: 1 },
        { id: 2, user_id: 3, user_nickname: '乙', amount: '1.20', create_time: 2 }
      ]);

      const detail = await giftService.getRedPacketDetail(9);

      expect(detail.packetNo).toBe('PK202610220001');
      expect(detail.claims).toHaveLength(2);
      expect(detail.claims[0]).toMatchObject({ userId: 2, userNickname: '甲', amount: 0.8 });
    });

    it('rejects a missing packet', async () => {
      RedPacket.findByPk.mockResolvedValue(null);
      await expect(giftService.getRedPacketDetail(9)).rejects.toThrow('红包不存在');
    });
  });

  describe('deleteRedPacket', () => {
    it('rejects a missing packet and rolls back', async () => {
      const tx = txn();
      sequelize.transaction.mockResolvedValue(tx);
      RedPacket.findByPk.mockResolvedValue(null);

      await expect(giftService.deleteRedPacket(9)).rejects.toThrow('红包不存在');
      expect(tx.rollback).toHaveBeenCalled();
      expect(RedPacketLog.destroy).not.toHaveBeenCalled();
    });

    it('refuses to delete a packet that still has unclaimed balance', async () => {
      const tx = txn();
      sequelize.transaction.mockResolvedValue(tx);
      RedPacket.findByPk.mockResolvedValue(packetRow({ remain_num: 1, remain_amount: 1 }));

      await expect(giftService.deleteRedPacket(9)).rejects.toThrow('未领取余额');
      expect(tx.rollback).toHaveBeenCalled();
      expect(RedPacketLog.destroy).not.toHaveBeenCalled();
    });

    it('deletes claim logs and the packet in one transaction', async () => {
      const tx = txn();
      sequelize.transaction.mockResolvedValue(tx);
      const packet = packetRow();
      RedPacket.findByPk.mockResolvedValue(packet);
      RedPacketLog.destroy.mockResolvedValue(2);

      const result = await giftService.deleteRedPacket(9);

      expect(RedPacketLog.destroy).toHaveBeenCalledWith({ where: { packet_id: 9 }, transaction: tx });
      expect(packet.destroy).toHaveBeenCalledWith({ transaction: tx });
      expect(tx.commit).toHaveBeenCalled();
      expect(result).toMatchObject({ id: 9, packetNo: 'PK202610220001', deletedLogs: 2, forced: false });
    });

    it('allows forced deletion of a packet with unclaimed balance', async () => {
      const tx = txn();
      sequelize.transaction.mockResolvedValue(tx);
      const packet = packetRow({ remain_num: 1, remain_amount: 1 });
      RedPacket.findByPk.mockResolvedValue(packet);
      RedPacketLog.destroy.mockResolvedValue(0);

      const result = await giftService.deleteRedPacket(9, { force: true });

      expect(tx.commit).toHaveBeenCalled();
      expect(result).toMatchObject({ deletedLogs: 0, forced: true });
    });
  });
});
