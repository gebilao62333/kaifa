const response = require('./response');

// vipStatus.requireVip 抛出的 VIP_REQUIRED 错误统一转成 422，
// 各控制层只需在 catch 里 return handleVipGate(res, error)。
const isVipGateError = (error) => !!error && error.code === 'VIP_REQUIRED';

const handleVipGate = (res, error) =>
  response.unprocessableEntity(res, error.message || '开通 VIP 后可使用该权益');

module.exports = { isVipGateError, handleVipGate };
