# 🔍 Code Review Report

## Summary

| Metric | Value |
|--------|-------|
| **Overall Score** | 8/100 |
| **Files Reviewed** | 1 |
| **Critical Issues** | 3 |
| **High Priority Tests** | 3 |
| **Refactoring Opportunities** | 5 |

## 🎯 Top Recommendations

1. 🚨 **security**: Do not merge PR #2 as-is. Parameterize searchTodos (line 121), searchTodosByStatus (line 132), and getTodosByUser (line 143) using $n placeholders, matching getTodoById.
   - Files: src/todo.ts

2. 🚨 **security**: Add authorization to getTodosByUser so the caller can only read their own todos. Derive userId from the authenticated session, not from caller input.
   - Files: src/todo.ts

3. ⚠️ **bug-risk**: Confirm the user_todos table exists (add migration or schema docs), or query a todos.user_id column directly if one exists.
   - Files: src/todo.ts

4. ⚠️ **bug-risk**: Type completed as boolean and parse 'true'/'false' strictly at the boundary. Reject other values with RangeError.
   - Files: src/todo.ts

5. ⚠️ **testing**: Add Jest tests for the new functions (none exist; coverage 0%). Include injection payloads, LIKE wildcards, empty keyword, and invalid completed values. Expected to fail until the parameterization fixes land.
   - Files: src/todo.ts

## 📁 File Details

### 📄 `src/todo.ts`

**Quality Score:** 8/100 | **Coverage:** ~0%

#### Issues (14)
  - Line 121: `critical` searchTodos interpolates keyword into a template literal (LIKE '%${keyword}%') and calls db.query with no params. A payload such as ' OR 1=1 -- alters the query.
  - Line 132: `critical` searchTodosByStatus concatenates completed into SQL: "SELECT * FROM todos WHERE completed = " + completed. Arbitrary SQL can be injected through this parameter.
  - Line 143: `critical` getTodosByUser interpolates userId into the JOIN query (ut.user_id = '${userId}'). SQL injection.

  *...and 11 more*

#### Test Gaps (8)
  - `searchTodos (lines 119-124)` (critical priority)
  - `searchTodosByStatus (lines 130-135)` (critical priority)

  *...and 6 more*

#### Refactoring Opportunities (5)
  - **pattern-improvement**: Replace string interpolation and concatenation with $n placeholders, matching getTodoById and createTodo.
  - **extract-function**: Extract escapeLike for LIKE metacharacters so wildcard handling lives in one tested place.

  *...and 3 more*

---

*Generated at 2026-12-12T00:00:00Z • Duration: 183896ms*
