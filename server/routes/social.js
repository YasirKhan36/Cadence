import express from 'express';
import pool from '../db/connection.js';
import { requireUser } from '../auth.js';

const router = express.Router();

// Own posts for the Profile tab, newest first, with a count of visible comments.
// Same columns and filter as 2.2, limited to the signed-in user.
router.get('/posts/mine', requireUser, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT
         p.\`PostNumber\`,
         p.\`Body\`,
         p.\`CreatedAt\`,
         (SELECT COUNT(*) FROM \`COMMENT\` AS c
          WHERE c.\`PostOwnerUserID\` = p.\`UserID\`
            AND c.\`PostNumber\` = p.\`PostNumber\`
            AND c.\`DeletedAt\` IS NULL) AS \`Comments\`
     FROM \`SOCIAL_POST\` AS p
     WHERE p.\`UserID\` = ?
       AND p.\`DeletedAt\` IS NULL
     ORDER BY p.\`CreatedAt\` DESC, p.\`PostNumber\` DESC`,
    [req.userId]
  );
  res.json(rows);
});

// 2.6 Edit own post.
router.put('/posts/:postNumber', requireUser, async (req, res) => {
  const body = (req.body?.body ?? '').trim();
  if (!body) {
    return res.status(400).json({ error: 'Post cannot be empty' });
  }

  const [result] = await pool.execute(
    `UPDATE \`SOCIAL_POST\`
     SET \`Body\` = ?
     WHERE \`UserID\` = ?
       AND \`PostNumber\` = ?
       AND \`DeletedAt\` IS NULL`,
    [body, req.userId, Number(req.params.postNumber)]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Post not found' });
  }
  res.json({ ok: true });
});

// 2.6 Remove own post. Rows are kept and hidden so admin records still point somewhere.
router.delete('/posts/:postNumber', requireUser, async (req, res) => {
  const [result] = await pool.execute(
    `UPDATE \`SOCIAL_POST\`
     SET \`DeletedAt\` = NOW()
     WHERE \`UserID\` = ?
       AND \`PostNumber\` = ?
       AND \`DeletedAt\` IS NULL`,
    [req.userId, Number(req.params.postNumber)]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({ error: 'Post not found' });
  }
  res.json({ ok: true });
});

export default router;
