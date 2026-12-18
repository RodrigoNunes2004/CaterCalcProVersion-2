# Recipe image — test matrix (proposed)

| Test | Mock |
|------|------|
| Valid JPEG upload | Storage mock |
| Reject `application/x-php` | — |
| Reject > max bytes | — |
| Associate image with recipe in org | DB fixture |
| Cross-tenant GET 403 | Two orgs |
| Delete image removes object | Storage mock |
| AI generate failure → user message | Mock provider |
| Recipe costing unchanged after image upload | Snapshot costs |

Implement when upload API lands; not in current P0 recipe text delivery.