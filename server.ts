import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { connectDB } from "./server/db.ts";
import {
  authMiddleware,
  authControllers,
  friendControllers,
  groupControllers,
  expenseControllers,
  settlementControllers,
  notificationControllers,
  adminControllers,
  recurringBillControllers,
  paymentControllers,
  currencyControllers,
  debtControllers,
  analyticsControllers,
  calculateGroupBalances,
  AuthRequest,
} from "./server/controllers.ts";
import { GroupModel, ExpenseModel, SettlementModel } from "./server/models.ts";

dotenv.config();

const app = express();
const PORT = 3000;

// Enable JSON parse and url encoding
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Standard logger middleware
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString().substring(11, 19)}] ${req.method} ${req.path}`);
  next();
});

// Configure API Routing Table
const apiRouter = express.Router();

// 1. Auth routes
apiRouter.post("/auth/register", authControllers.register);
apiRouter.post("/auth/login", authControllers.login);
apiRouter.get("/auth/profile", authMiddleware, authControllers.getProfile);
apiRouter.put("/auth/profile", authMiddleware, authControllers.updateProfile);
apiRouter.put("/auth/change-password", authMiddleware, authControllers.changePassword);

// 2. Friend routes
apiRouter.get("/friends/search", authMiddleware, friendControllers.searchUsers);
apiRouter.get("/friends", authMiddleware, friendControllers.getFriends);
apiRouter.get("/friends/requests", authMiddleware, friendControllers.getRequests);
apiRouter.post("/friends/request", authMiddleware, friendControllers.sendRequest);
apiRouter.post("/friends/respond", authMiddleware, friendControllers.respondRequest);
apiRouter.delete("/friends/:id", authMiddleware, friendControllers.removeFriend);

// 3. Group routes
apiRouter.get("/groups", authMiddleware, groupControllers.getGroups);
apiRouter.post("/groups/create", authMiddleware, groupControllers.createGroup);
apiRouter.get("/groups/:id", authMiddleware, groupControllers.getGroupDetails);
apiRouter.put("/groups/:id/update", authMiddleware, groupControllers.updateGroup);
apiRouter.post("/groups/:id/leave", authMiddleware, groupControllers.leaveGroup);
apiRouter.delete("/groups/:id/delete", authMiddleware, groupControllers.deleteGroup);

// 4. Expense routes
apiRouter.post("/expenses", authMiddleware, expenseControllers.addExpense);
apiRouter.get("/expenses/:id", authMiddleware, expenseControllers.getDetails);
apiRouter.put("/expenses/:id", authMiddleware, expenseControllers.editExpense);
apiRouter.delete("/expenses/:id/delete", authMiddleware, expenseControllers.deleteExpense);
apiRouter.post("/expenses/ocr", authMiddleware, expenseControllers.uploadAttachment);
apiRouter.get("/expenses/stats/categories", authMiddleware, expenseControllers.categoryStats);
apiRouter.post("/expenses/import", authMiddleware, expenseControllers.bulkImport);

// 5. Settlement & Gateway Payment routes
apiRouter.post("/settlements", authMiddleware, settlementControllers.settlePayment);
apiRouter.post("/payments/checkout", authMiddleware, paymentControllers.checkoutSession);
apiRouter.post("/payments/verify", authMiddleware, paymentControllers.verifyPayment);
apiRouter.get("/payments/methods", authMiddleware, paymentControllers.getMethods);
apiRouter.get("/payments/history", authMiddleware, paymentControllers.getHistory);
apiRouter.post("/payments/webhook", paymentControllers.webhook);

// 6. Notification routes
apiRouter.get("/notifications", authMiddleware, notificationControllers.getNotifications);
apiRouter.put("/notifications/:id/read", authMiddleware, notificationControllers.markAsRead);
apiRouter.put("/notifications/read-all", authMiddleware, notificationControllers.markAllRead);
apiRouter.delete("/notifications/:id", authMiddleware, notificationControllers.deleteNotification);
apiRouter.put("/notifications/preferences", authMiddleware, notificationControllers.updatePreferences);

// 7. Admin routes
apiRouter.get("/admin/stats", authMiddleware, adminControllers.checkAdmin, adminControllers.getStats);
apiRouter.get("/admin/users", authMiddleware, adminControllers.checkAdmin, adminControllers.getUsers);
apiRouter.put("/admin/users/:id/role", authMiddleware, adminControllers.checkAdmin, adminControllers.updateUserRole);
apiRouter.delete("/admin/users/:id", authMiddleware, adminControllers.checkAdmin, adminControllers.deleteUser);
apiRouter.get("/admin/audit-logs", authMiddleware, adminControllers.checkAdmin, adminControllers.getAuditLogs);

// 8. Recurring Bills & Subscriptions routes
apiRouter.get("/recurring-bills", authMiddleware, recurringBillControllers.getBills);
apiRouter.post("/recurring-bills", authMiddleware, recurringBillControllers.createBill);
apiRouter.put("/recurring-bills/:id", authMiddleware, recurringBillControllers.updateBill);
apiRouter.post("/recurring-bills/:id/trigger", authMiddleware, recurringBillControllers.triggerBill);
apiRouter.delete("/recurring-bills/:id", authMiddleware, recurringBillControllers.deleteBill);

// 9. Currency Conversion routes
apiRouter.get("/currency/rates", currencyControllers.getRates);
apiRouter.post("/currency/convert", currencyControllers.convert);
apiRouter.get("/currency/supported", currencyControllers.getSupported);
apiRouter.put("/currency/default", authMiddleware, currencyControllers.setDefault);

// 10. Debt-Simplification routes
apiRouter.get("/debts/group/:groupId", authMiddleware, debtControllers.getGroupDebts);
apiRouter.put("/debts/group/:groupId/simplify", authMiddleware, debtControllers.simplifyToggle);
apiRouter.get("/debts/summary", authMiddleware, debtControllers.getSummary);
apiRouter.post("/debts/clear-all", authMiddleware, debtControllers.clearAll);
apiRouter.get("/debts/network", authMiddleware, debtControllers.getNetworkGraph);

// 11. Budget Analytics & Insights routes
apiRouter.get("/analytics/monthly-trends", authMiddleware, analyticsControllers.getMonthlyTrends);
apiRouter.get("/analytics/category-breakdown", authMiddleware, analyticsControllers.getCategoryBreakdown);
apiRouter.get("/analytics/peer-balances", authMiddleware, analyticsControllers.getPeerBalances);
apiRouter.get("/analytics/budget-alerts", authMiddleware, analyticsControllers.getBudgetAlerts);
apiRouter.get("/analytics/spending-patterns", authMiddleware, analyticsControllers.getSpendingPatterns);
apiRouter.put("/analytics/budget", authMiddleware, analyticsControllers.setBudget);

// 8. Global Dashboard Analytics & Summary route
apiRouter.get("/dashboard/summary", authMiddleware, async (req: AuthRequest, res: any) => {
  try {
    const userId = req.userId!;
    
    // Load joined groups
    const groups = await GroupModel.find({ members: userId });
    
    let totalOwed = 0;
    let totalToReceive = 0;
    let netBalance = 0;
    
    const groupSummaries: any[] = [];
    
    // Process each group balance to extract total owed / to receive
    for (const g of groups) {
      const expenses = await ExpenseModel.find({ groupId: g._id });
      const settlements = await SettlementModel.find({ groupId: g._id });
      const { breakdown, suggestedSettlements } = calculateGroupBalances(g.members, expenses, settlements);
      
      const selfBreakdown = breakdown.find((b: any) => b.userId === userId);
      const balance = selfBreakdown ? selfBreakdown.netBalance : 0;
      
      netBalance += balance;
      if (balance > 0) {
        totalToReceive += balance;
      } else if (balance < 0) {
        totalOwed += Math.abs(balance);
      }
      
      // Filter settlements involving the current user
      const userSettlements = suggestedSettlements.filter(
        (s: any) => s.fromUserId === userId || s.toUserId === userId
      );
      
      groupSummaries.push({
        _id: g._id,
        name: g.name,
        netBalance: balance,
        suggestedSettlements: userSettlements,
      });
    }
    
    // Fetch user's individual transactions across all joined groups to generate spending timeline
    const allExpenses = await ExpenseModel.find();
    
    // Process category spendings (user's personal splits)
    const categoryTotals: Record<string, number> = {
      Food: 0,
      Travel: 0,
      Shopping: 0,
      Bills: 0,
      Entertainment: 0,
      Other: 0,
    };
    
    let userTotalSpendings = 0;
    
    // Timeline breakdown
    const monthlySpending: Record<string, number> = {};
    const recentExpenses: any[] = [];
    
    allExpenses.forEach((exp: any) => {
      // User paid for it OR is included in splits
      const payerId = typeof exp.paidBy === "object" ? exp.paidBy._id : exp.paidBy;
      const isPayer = payerId === userId;
      
      const inSplit = exp.splits.find((s: any) => {
        const sUserId = typeof s.userId === "object" ? s.userId._id : s.userId;
        return sUserId === userId;
      });
      
      if (isPayer || inSplit) {
        // Record category allocation
        if (inSplit) {
          const cat = exp.category as string;
          if (categoryTotals[cat] !== undefined) {
            categoryTotals[cat] += inSplit.amount;
          } else {
            categoryTotals["Other"] += inSplit.amount;
          }
          userTotalSpendings += inSplit.amount;
          
          // Monthly spending allocation (using transaction date)
          const dateObj = new Date(exp.date);
          const monthKey = dateObj.toLocaleString("default", { month: "short", year: "2-digit" });
          monthlySpending[monthKey] = (monthlySpending[monthKey] || 0) + inSplit.amount;
        }
        
        // Push to recent transaction feed
        recentExpenses.push({
          _id: exp._id,
          description: exp.description,
          amount: exp.amount,
          category: exp.category,
          date: exp.date,
          paidByName: isPayer ? "You" : (typeof exp.paidBy === "object" ? exp.paidBy.name : "A Friend"),
          personalSplitAmount: inSplit ? inSplit.amount : 0,
        });
      }
    });
    
    // Formulate Recharts compliant data structures
    const categoryData = Object.keys(categoryTotals).map((name) => ({
      name,
      value: Math.round(categoryTotals[name] * 100) / 100,
    }));
    
    // Order months chronologically (last 6 months)
    const monthData = Object.keys(monthlySpending)
      .map((month) => ({
        month,
        amount: Math.round(monthlySpending[month] * 100) / 100,
      }))
      .slice(-6); // last 6 records
      
    res.json({
      success: true,
      data: {
        stats: {
          totalGroups: groups.length,
          netBalance: Math.round(netBalance * 100) / 100,
          totalOwed: Math.round(totalOwed * 100) / 100,
          totalToReceive: Math.round(totalToReceive * 100) / 100,
          totalSpendings: Math.round(userTotalSpendings * 100) / 100,
        },
        groupSummaries,
        categoryChart: categoryData,
        monthlyChart: monthData,
        recentExpenses: recentExpenses.slice(0, 5), // top 5
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Mount the API router
app.use("/api", apiRouter);

// Start Database and serve Vite or Production Assets
async function bootApp() {
  await connectDB();
  
  if (process.env.NODE_ENV !== "production") {
    // Development mode with Vite Middleware
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("⚡ Vite development server mounted successfully.");
  } else {
    // Production Mode: static distribution files
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
    console.log("📦 Production assets distribution mounted successfully.");
  }
  
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 SplitWise++ Server running on http://localhost:${PORT}`);
  });
}

bootApp().catch((err) => {
  console.error("❌ Failed to launch SplitWise++ application:", err);
});
