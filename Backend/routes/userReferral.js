const express = require('express');
const router = express.Router();

const authMiddleware = require('../middlewares/authMiddleware');
const { supabase } = require('../config/supabase');
const { referralService } = require('../services/referralService');

// All referral user routes require authentication
router.use(authMiddleware);

function buildMeta(page, limit, total) {
  const totalPages = Math.ceil(total / limit) || 1;
  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
}

// GET /user/referral/stats
// Returns high-level referral statistics for the current user
router.get('/stats', async (req, res) => {
  try {
    const userId = req.user.id;

    // Base stats from referralService
    const stats = await referralService.getReferralStats(userId);

    // Get user's referral code for URL
    const { data: userRow } = await supabase
      .from('users')
      .select('referral_code')
      .eq('id', userId)
      .single();

    const referralCode = userRow?.referral_code || '';
    const frontendUrl = process.env.FRONTEND_URL || '';
    const referralUrl = referralCode
      ? `${frontendUrl.replace(/\/$/, '')}/register?ref=${referralCode}`
      : '';

    // Compute some derived stats
    const totalReferrals = stats.total_referrals || 0;
    const activeReferrals = stats.approved_referrals || 0;
    const totalEarnings = (stats.total_bonus_earned || 0) + (stats.total_commission_earned || 0);
    const availableBalance = stats.pending_commission || 0;

    const conversionRate = totalReferrals > 0
      ? Number(((activeReferrals / totalReferrals) * 100).toFixed(2))
      : 0;

    // Basic monthly metrics (approximate: last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const { data: monthlyReferrals } = await supabase
      .from('referrals')
      .select('id, status, created_at')
      .eq('referrer_id', userId)
      .gte('created_at', thirtyDaysAgo.toISOString());

    const thisMonthReferrals = monthlyReferrals?.length || 0;

    const { data: monthlyEarnings } = await supabase
      .from('referral_earnings')
      .select('amount, status, created_at')
      .eq('referrer_id', userId)
      .gte('created_at', thirtyDaysAgo.toISOString());

    const thisMonthEarnings = monthlyEarnings
      ? monthlyEarnings
          .filter((e) => ['available', 'paid'].includes(e.status))
          .reduce((sum, e) => sum + parseFloat(e.amount), 0)
      : 0;

    const response = {
      totalReferrals,
      activeReferrals,
      totalEarnings,
      availableBalance,
      pendingWithdrawals: 0,
      thisMonthEarnings,
      thisMonthReferrals,
      conversionRate,
      referralCode,
      referralUrl,
    };

    return res.json({
      success: true,
      message: 'Referral statistics retrieved successfully',
      data: response,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('user/referral/stats error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve referral statistics',
    });
  }
});

// GET /user/referral/history
// Returns paginated list of referred users
router.get('/history', async (req, res) => {
  try {
    const userId = req.user.id;
    const page = parseInt(req.query.page || '1', 10);
    const limit = parseInt(req.query.limit || '20', 10);
    const offset = (page - 1) * limit;

    const { data, error, count } = await supabase
      .from('referrals')
      .select(
        `
        id,
        referred_id,
        status,
        created_at,
        users!referrals_referred_id_fkey(full_name, email, created_at)
      `,
        { count: 'exact' },
      )
      .eq('referrer_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      console.error('user/referral/history error:', error);
      return res.status(500).json({ success: false, message: 'Failed to retrieve referral history' });
    }

    const total = count || 0;

    const records = (data || []).map((row) => {
      const user = row.users || {};
      const statusRaw = row.status || 'pending';
      let status = 'pending';
      if (statusRaw === 'approved') status = 'active';
      else if (statusRaw === 'rejected') status = 'inactive';

      return {
        id: String(row.id),
        referredUserId: String(row.referred_id),
        referredUserName: user.full_name || 'Unknown',
        referredUserEmail: user.email || '',
        joinedAt: user.created_at || row.created_at,
        status,
        totalTransactions: 0,
        totalSpent: 0,
        commissionEarned: 0,
        lastActivity: row.created_at,
      };
    });

    const meta = buildMeta(page, limit, total);

    return res.json({
      success: true,
      message: 'Referral history retrieved successfully',
      data: {
        data: records,
        meta,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('user/referral/history error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve referral history' });
  }
});

// GET /user/referral/withdrawals
// List referral withdrawals derived from transactions of type 'referral_withdrawal'
router.get('/withdrawals', async (req, res) => {
  try {
    const userId = req.user.id;
    const page = parseInt(req.query.page || '1', 10);
    const limit = parseInt(req.query.limit || '20', 10);
    const offset = (page - 1) * limit;

    let query = supabase
      .from('transactions')
      .select('id, amount, status, payment_reference, created_at, metadata', { count: 'exact' })
      .eq('user_id', userId)
      .eq('type', 'referral_withdrawal')
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    const { data, error, count } = await query;

    if (error) {
      console.error('user/referral/withdrawals error:', error);
      return res
        .status(500)
        .json({ success: false, message: 'Failed to retrieve withdrawal history' });
    }

    const total = count || 0;

    const records = (data || []).map((tx) => {
      return {
        id: String(tx.id),
        amount: parseFloat(tx.amount),
        status: tx.status || 'completed',
        method: 'wallet',
        requestedAt: tx.created_at,
        processedAt: tx.created_at,
        completedAt: tx.created_at,
        reference: tx.payment_reference,
        bankDetails: undefined,
        failureReason: tx.metadata?.failure_reason,
      };
    });

    const meta = buildMeta(page, limit, total);

    return res.json({
      success: true,
      message: 'Withdrawal history retrieved successfully',
      data: {
        data: records,
        meta,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('user/referral/withdrawals error:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Failed to retrieve withdrawal history' });
  }
});

// POST /user/referral/withdraw
// Create a new referral withdrawal (credits wallet and records a transaction)
router.post('/withdraw', async (req, res) => {
  try {
    const userId = req.user.id;
    const { amount } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid withdrawal amount' });
    }

    // Check available referral earnings
    const { data: availableEarnings, error: earningsError } = await supabase
      .from('referral_earnings')
      .select('amount')
      .eq('referrer_id', userId)
      .eq('status', 'available');

    if (earningsError) {
      console.error('Check available earnings error:', earningsError);
      return res
        .status(500)
        .json({ success: false, message: 'Failed to check available referral earnings' });
    }

    const totalAvailable = (availableEarnings || []).reduce(
      (sum, e) => sum + parseFloat(e.amount),
      0,
    );
    const withdrawalAmount = parseFloat(amount);

    if (totalAvailable < withdrawalAmount) {
      return res
        .status(400)
        .json({ success: false, message: 'Insufficient referral earnings' });
    }

    const minWithdrawal = parseFloat(process.env.MIN_REFERRAL_WITHDRAWAL || '500');
    if (withdrawalAmount < minWithdrawal) {
      return res.status(400).json({
        success: false,
        message: `Minimum withdrawal amount is ₦${minWithdrawal}`,
      });
    }

    // Get user's wallet
    const { data: walletData, error: walletError } = await supabase
      .from('wallets')
      .select('balance, total_deposits')
      .eq('user_id', userId)
      .single();

    if (walletError || !walletData) {
      return res.status(404).json({ success: false, message: 'Wallet not found' });
    }

    const currentBalance = parseFloat(walletData.balance);
    const newBalance = currentBalance + withdrawalAmount;

    // Update wallet balance
    const { error: updateWalletError } = await supabase
      .from('wallets')
      .update({
        balance: newBalance,
        total_deposits: parseFloat(walletData.total_deposits || 0) + withdrawalAmount,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId);

    if (updateWalletError) {
      console.error('Update wallet balance error:', updateWalletError);
      return res
        .status(500)
        .json({ success: false, message: 'Failed to update wallet balance' });
    }

    // Record withdrawal transaction
    const reference = `REF${Date.now()}`;
    const { data: transactionData, error: txError } = await supabase
      .from('transactions')
      .insert({
        user_id: userId,
        type: 'referral_withdrawal',
        amount: withdrawalAmount,
        description: 'Referral earnings withdrawal',
        status: 'completed',
        payment_reference: reference,
        balance_before: currentBalance,
        balance_after: newBalance,
      })
      .select()
      .single();

    if (txError) {
      console.error('Create referral withdrawal transaction error:', txError);
    }

    return res.json({
      success: true,
      message: 'Referral withdrawal processed successfully',
      data: {
        withdrawalId: transactionData?.id ? String(transactionData.id) : undefined,
        reference,
        status: transactionData?.status || 'completed',
        estimatedCompletionTime: null,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('user/referral/withdraw error:', error);
    return res.status(500).json({ success: false, message: 'Failed to process withdrawal' });
  }
});

// POST /user/referral/withdrawals/:id/cancel
// Currently not supported (no dedicated withdrawal records beyond wallet transactions)
router.post('/withdrawals/:id/cancel', async (req, res) => {
  return res.status(400).json({
    success: false,
    message: 'Cancelling referral withdrawals is not supported',
  });
});

// GET /user/referral/settings
// Returns basic referral configuration derived from environment variables
router.get('/settings', async (req, res) => {
  try {
    const direct = parseFloat(process.env.REFERRAL_BONUS || '100');
    const commissionPercentage = parseFloat(
      process.env.REFERRAL_COMMISSION_PERCENTAGE || '1',
    );
    const minWithdrawal = parseFloat(process.env.MIN_REFERRAL_WITHDRAWAL || '500');
    const withdrawalFee = parseFloat(process.env.REFERRAL_WITHDRAWAL_FEE || '0');

    const data = {
      rates: {
        directReferral: direct,
        indirectReferral: 0,
        transactionCommission: commissionPercentage,
      },
      minimumWithdrawal: minWithdrawal,
      withdrawalFee,
      payoutSchedule: 'instant',
      terms: [
        'Referral bonuses are credited when referred users complete their first transaction.',
        'Commission on subsequent transactions may be adjusted by platform configuration.',
      ],
    };

    return res.json({
      success: true,
      message: 'Referral settings retrieved successfully',
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('user/referral/settings error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve settings' });
  }
});

// POST /user/referral/generate-code
// Generate a new referral code (wrapper around existing logic)
router.post('/generate-code', async (req, res) => {
  try {
    const userId = req.user.id;

    // Generate new unique referral code (similar to referralController)
    let newReferralCode;
    let isUnique = false;
    let attempts = 0;

    while (!isUnique && attempts < 10) {
      newReferralCode = `STK${Date.now()}${Math.random()
        .toString(36)
        .substr(2, 6)
        .toUpperCase()}`;

      const { data: existingCode } = await supabase
        .from('users')
        .select('id')
        .eq('referral_code', newReferralCode)
        .single();

      if (!existingCode) {
        isUnique = true;
      } else {
        attempts++;
      }
    }

    if (!isUnique) {
      return res
        .status(500)
        .json({ success: false, message: 'Failed to generate unique referral code' });
    }

    const { error } = await supabase
      .from('users')
      .update({
        referral_code: newReferralCode,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      console.error('Update referral code error:', error);
      return res
        .status(500)
        .json({ success: false, message: 'Failed to update referral code' });
    }

    const frontendUrl = process.env.FRONTEND_URL || '';
    const referralUrl = `${frontendUrl.replace(/\/$/, '')}/register?ref=${newReferralCode}`;

    return res.json({
      success: true,
      message: 'New referral code generated successfully',
      data: {
        referralCode: newReferralCode,
        referralUrl,
        qrCodeUrl: null,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('user/referral/generate-code error:', error);
    return res.status(500).json({ success: false, message: 'Failed to generate referral code' });
  }
});

// GET /user/referral/leaderboard
router.get('/leaderboard', async (req, res) => {
  try {
    let { period = 'month', limit = '10' } = req.query;

    const periodMap = {
      week: 7,
      month: 30,
      year: 365,
    };

    const days = periodMap[period] || 30;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const { data: rows, error } = await supabase
      .from('referrals')
      .select(
        `
        referrer_id,
        users!referrals_referrer_id_fkey(full_name)
      `,
      )
      .eq('status', 'approved')
      .gte('created_at', startDate.toISOString());

    if (error) {
      console.error('user/referral/leaderboard error:', error);
      return res
        .status(500)
        .json({ success: false, message: 'Failed to retrieve leaderboard' });
    }

    const counts = {};
    (rows || []).forEach((row) => {
      const id = row.referrer_id;
      if (!counts[id]) {
        counts[id] = {
          userId: String(id),
          userName: row.users?.full_name || 'Unknown',
          totalReferrals: 0,
          totalEarnings: 0,
        };
      }
      counts[id].totalReferrals++;
    });

    const sorted = Object.values(counts).sort(
      (a, b) => b.totalReferrals - a.totalReferrals,
    );

    const limitNum = parseInt(limit, 10) || 10;
    const top = sorted.slice(0, limitNum).map((item, index) => ({
      rank: index + 1,
      userId: item.userId,
      userName: item.userName,
      totalReferrals: item.totalReferrals,
      totalEarnings: item.totalEarnings,
      badge: undefined,
    }));

    return res.json({
      success: true,
      message: 'Referral leaderboard retrieved successfully',
      data: top,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('user/referral/leaderboard error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve leaderboard' });
  }
});

// GET /user/referral/analytics
// Minimal analytics implementation to satisfy frontend expectations
router.get('/analytics', async (req, res) => {
  try {
    const userId = req.user.id;
    const { start_date, end_date } = req.query;

    let start = start_date ? new Date(start_date) : new Date();
    let end = end_date ? new Date(end_date) : new Date();

    if (!start_date) {
      start.setDate(start.getDate() - 30);
    }

    const { data: referrals } = await supabase
      .from('referrals')
      .select('created_at')
      .eq('referrer_id', userId)
      .gte('created_at', start.toISOString())
      .lte('created_at', end.toISOString());

    const { data: earnings } = await supabase
      .from('referral_earnings')
      .select('amount, created_at, status')
      .eq('referrer_id', userId)
      .gte('created_at', start.toISOString())
      .lte('created_at', end.toISOString());

    const totalReferrals = referrals?.length || 0;
    const totalEarnings = earnings
      ? earnings.reduce((sum, e) => sum + parseFloat(e.amount), 0)
      : 0;

    const conversionRate = 0; // not enough data for proper funnel; leave as 0
    const averageEarningsPerReferral = totalReferrals
      ? Number((totalEarnings / totalReferrals).toFixed(2))
      : 0;

    // Group by day
    const dayMap = {};
    (referrals || []).forEach((r) => {
      const d = new Date(r.created_at).toISOString().slice(0, 10);
      if (!dayMap[d]) {
        dayMap[d] = { referrals: 0, earnings: 0 };
      }
      dayMap[d].referrals++;
    });

    (earnings || []).forEach((e) => {
      const d = new Date(e.created_at).toISOString().slice(0, 10);
      if (!dayMap[d]) {
        dayMap[d] = { referrals: 0, earnings: 0 };
      }
      dayMap[d].earnings += parseFloat(e.amount);
    });

    const dailyBreakdown = Object.entries(dayMap)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([date, v]) => ({
        date,
        referrals: v.referrals,
        earnings: v.earnings,
      }));

    const result = {
      totalEarnings,
      totalReferrals,
      conversionRate,
      averageEarningsPerReferral,
      dailyBreakdown,
      topPerformingChannels: [],
    };

    return res.json({
      success: true,
      message: 'Referral analytics retrieved successfully',
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('user/referral/analytics error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve analytics' });
  }
});

module.exports = router;
