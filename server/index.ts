import axios from "axios";
import express from "express";
import { logAudit } from "../scripts/lib/audit";
import { generateBills, overdueCheck } from "../scripts/lib/generateBills";
import type { Alert, AlertStatus, Bill, Payment, PaymentMethod } from "../src/shared/types/phase3";

const app = express();
const PORT = Number(process.env.OPS_PORT ?? 3002);
const API_BASE_URL = process.env.API_BASE_URL ?? "http://localhost:3001";
const billLocks = new Map<string, Promise<unknown>>();

function withBillLock<T>(billId: string, task: () => Promise<T>): Promise<T> {
  const previous = billLocks.get(billId) ?? Promise.resolve();
  const next = previous.then(task, task);
  const cleanup = next.finally(() => {
    if (billLocks.get(billId) === cleanup) {
      billLocks.delete(billId);
    }
  });
  billLocks.set(billId, cleanup);
  return next;
}

app.use(express.json());

app.post("/ops/generate-bills", async (req, res) => {
  try {
    const { month } = req.body as { month?: string };
    if (!month) {
      res.status(400).json({ error: "month (YYYY-MM) is required" });
      return;
    }
    const result = await generateBills(month);
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to generate bills";
    res.status(500).json({ error: message });
  }
});

app.post("/ops/overdue-check", async (req, res) => {
  try {
    const { today } = (req.body ?? {}) as { today?: string };
    const result = await overdueCheck(today);
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to run overdue check";
    res.status(500).json({ error: message });
  }
});

app.post("/payments/pay", async (req, res) => {
  const { billId, userId, method, idempotencyKey } = (req.body ?? {}) as {
    billId?: string;
    userId?: string;
    method?: PaymentMethod;
    idempotencyKey?: string;
  };

  if (!billId || !userId || !method || !idempotencyKey) {
    res.status(400).json({
      error: "billId, userId, method, and idempotencyKey are required",
    });
    return;
  }

  try {
    const result = await withBillLock(billId, async () => {
      const existingRes = await axios.get<Payment[]>(`${API_BASE_URL}/payments`, {
        params: { idempotencyKey },
      });
      if (existingRes.data.length > 0) {
        return { status: 200, body: existingRes.data[0] };
      }

      const billRes = await axios.get<Bill>(
        `${API_BASE_URL}/bills/${encodeURIComponent(billId)}`,
      );
      const bill = billRes.data;

      if (bill.status === "Paid") {
        return { status: 409, body: { error: "Bill is already Paid" } };
      }

      const delayMs = 1000 + Math.floor(Math.random() * 1000);
      await new Promise((resolve) => setTimeout(resolve, delayMs));

      const succeeded = Math.random() < 0.8;
      const now = new Date().toISOString();
      const transactionId = `txn-${crypto.randomUUID()}`;
      const amount = Number(bill.total);

      const payment: Payment = {
        id: `pay-${crypto.randomUUID()}`,
        billId: bill.id,
        userId,
        amount,
        method,
        status: succeeded ? "SUCCESS" : "FAILED",
        transactionId,
        time: now,
        idempotencyKey,
      };

      await axios.post(`${API_BASE_URL}/payments`, payment);

      if (succeeded) {
        await axios.patch(`${API_BASE_URL}/bills/${encodeURIComponent(bill.id)}`, {
          status: "Paid",
        });
        await axios.post(`${API_BASE_URL}/notifications`, {
          id: `notif-${crypto.randomUUID()}`,
          userId,
          channel: "in-app",
          content: `Payment of ${amount.toFixed(2)} succeeded (Transaction ${transactionId}).`,
          read: false,
          sent: true,
          createdAt: now,
        });
        await logAudit(userId, "payment_succeeded", "Payment", payment.id, "success");
      } else {
        await logAudit(userId, "payment_failed", "Payment", payment.id, "failure");
      }

      return { status: 200, body: payment };
    });

    res.status(result.status).json(result.body);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Payment processing failed";
    res.status(500).json({ error: message });
  }
});

app.patch("/ops/alerts/:id/status", async (req, res) => {
  const { id } = req.params;
  const { status, note, userId } = (req.body ?? {}) as {
    status?: AlertStatus;
    note?: string;
    userId?: string;
  };

  if (!userId || (status !== "Acknowledged" && status !== "Resolved")) {
    res.status(400).json({
      error: "userId and status ('Acknowledged' | 'Resolved') are required",
    });
    return;
  }

  try {
    const [alertRes, userRes] = await Promise.all([
      axios.get<Alert>(`${API_BASE_URL}/alerts/${encodeURIComponent(id)}`),
      axios.get<{ id: string; role: string; zoneId?: string | null }>(
        `${API_BASE_URL}/users/${encodeURIComponent(userId)}`,
      ),
    ]);

    const alert = alertRes.data;
    const actor = userRes.data;

    if (actor.role === "zoneAdmin" && actor.zoneId !== alert.zoneId) {
      res.status(403).json({
        error: "Zone admin cannot modify an alert outside their zone",
      });
      return;
    }

    const validTransition =
      (alert.status === "Open" && status === "Acknowledged") ||
      (alert.status === "Acknowledged" && status === "Resolved");

    if (!validTransition) {
      res.status(400).json({
        error: `Invalid status transition from ${alert.status} to ${status}`,
      });
      return;
    }

    const changedAt = new Date().toISOString();
    const updatedRes = await axios.patch<Alert>(
      `${API_BASE_URL}/alerts/${encodeURIComponent(id)}`,
      {
        status,
        note: note ?? alert.note ?? "",
        changedBy: userId,
        changedAt,
      },
    );

    await logAudit(userId, "alert_status_changed", "Alert", id, "success");
    res.json(updatedRes.data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update alert status";
    res.status(500).json({ error: message });
  }
});

app.listen(PORT, () => {
  console.log(`[ops-server] Listening on http://localhost:${PORT}`);
});
