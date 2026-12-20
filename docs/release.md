# IPCOS release and recovery

This procedure supersedes earlier deployment instructions. Student access stays NIM-only.
Record evidence privately. Never commit credentials, personal data, raw course files or Apps Script editor exports.

## Version register

| Item | Recorded state | Verification required |
| --- | --- | --- |
| Git | b4044a5 before the lock fix, b459209 local lock fix | Record candidate SHA, previous known-good deployment IDs and CI URL |
| Backend | 43 is historical documentation only | Owner records active immutable version, endpoint identity, sheet identity and module hashes |
| Candidate | Features.gs and Next.gs, including embedded helpers | Compare mirrors and deployed code, no duplicate functions |
| Private Kode.gs | Absent from Git | Compare registration and update handlers against the two transaction fixtures. Port only reviewed acknowledgement handling to the isolated project. Fixtures alone do not change this module. |
| Recovery | Synthetic local rehearsal only | Cloud recovery duration, loss window and operator acceptance pending |

## Gates and rollback

1. Check Git status, NIM-only payload and exact diff. Run the release tests with Node 24 and mock data. Keep the previous frontend and backend versions retrievable. Freeze publication if their identities cannot be verified.
2. Record the current Pages source and deployed SHA. Keep Pages pinned to the previous release while main is under test. Keep Vercel automatic publication from main disabled in vercel.json. Verify the exact push SHA in GitHub Actions, inspect both hosts and stop on unexpected deployments. A failed gate leaves both holds in place. Revert candidate changes separately from the hold.
3. In a separate project, bind only synthetic Sheets, Drive and properties. Confirm no shared IDs or triggers. Test the old frontend with the candidate backend, the candidate pair and the rollback pair. Compare request IDs, owner-scoped records, upload bytes, quota and review counts after lost responses and retries. Reject missing files, duplicate commits or unauthorized records. If compatibility fails, hold publication.
4. Record approved peak demand, latency/error limits and recovery targets. Rehearse backup, restore and load below. Obtain recorded privacy acceptance for NIM-only access and student/admin academic acceptance. Require a fresh complete backup, a quiet write window and no active backup worker or lease. A code rollback cannot recover data.
5. After approval, update the existing Apps Script deployment to a verified compatible immutable version first. Keep its URL and schema. Smoke-test with dedicated test identities. If frontend changes are needed, remove the main hold in a reviewed commit, verify its own CI before promotion, then restore Pages to main at root only after verifying content. Confirm both host SHAs and endpoint version. Do not promote untested changes.
6. On inconsistent writes, disclosure, bad pairing or exceeded limits, pause affected writes, retain evidence and hold further promotion. Pin Pages to the last good SHA and restore the prior Vercel deployment. Drain workers before restoring the matching backend. Check private storage compatibility first. Reconcile transactions since the snapshot before reopening. Do not discard the candidate database or overwrite student data during diagnosis.

## Backup and restoration

The script lock protects the snapshot and batch claim. Attachment copying runs outside that lock. A nine-minute lease on IPCOS_BACKUP_JOB prevents another claimant during a normal execution. A completed batch saves the manifest before advancing its cursor and clearing the lease. A stopped worker can resume after expiry via the ten-minute trigger. Check for stalled jobs and missed snapshots even when status still shows an earlier success.

In an isolated drill, snapshot synthetic registrations, review history, quota, private rows, preparation and SOP content. Keep an independent expected inventory. Interrupt a batch, test overlap, then resume. Reject partial, failed or missing manifests. Restore the database copy into a separate working copy. Map originalId to copyId in links, document history and SOP files. Restore configuration and private data from the corresponding sheet or manifest according to storage mode. Keep access private. Compare all rows, IDs, file bytes, permissions, quota and service settings. Confirm student ownership, admin review and downloads. Test missing-file rejection. Record start, finish, last recoverable write and discrepancies. Proposed targets of four hours to recover and 24 hours maximum loss require owner approval.

After an ambiguous acknowledgement, retain files privately, reread the row, compare the request, signature, history and Drive links, then retry with the same request identity only where supported. Reconcile uncertain orphan files manually. Never delete from a failed read alone.

## Backend read audit

| Path | Cost or duplication | Next measured change |
| --- | --- | --- |
| Features.gs featureRegistrations | Scans all registrations for duplicate checks, receipts and document retrieval | Benchmark ID and NIM lookup with exact owner and status checks |
| SessionData.gs and Next.gs academicSnapshot | Admin session loads students and registrations, then loads both again for stages | Reuse immutable request-scoped inputs, preserve raw review versions |
| Next.gs nextRevisionRow, nextReviewRow, type change | Full row reads and a separate active-type scan | Read necessary columns under lock. Keep fresh confirmation reads after uncertain writes |
| Next.gs ipcosPrivateProps, intlSource | Rebuilds the private key map including unrelated entries | Reuse one map per operation and measure lookup size |
| Features.gs sopStorage and scheduledBackup | Full content lookup and snapshot inventory | Narrow SOP reads after checking duplicate rows. Keep complete snapshot inventory |

No latency gain is assumed. Benchmark synthetic small, typical and peak-sized sheets using the same workload. Record rows, request count, P50/P95/P99, timeout and lock waits, cold starts and account quotas. Compare 20 MiB combined uploads over a throttled link with typical files and concurrent backup. Count attempts separately from successful events.

## Operations and proposed retention

- Daily and during release, the operator checks execution failures, quota headroom, backup age, trigger presence, pending lease, Drive capacity and unconfirmed writes. Escalate missing or partial backups immediately to the designated owner through an approved channel. Record acknowledgement. Alert delivery must be separately tested.
- Weekly, reconcile attempts, retries, committed registrations and attachment inventories. Review failures with the academic administrator. Collect only aggregates and pseudonymous run identifiers.
- Monthly and before major changes, rehearse isolated recovery and rollback. Review capacity before each deadline. Record evidence and owner decisions.
- Pending institutional approval retain existing private backups. Proposed rotation keeps 30 daily and 12 monthly verified copies subject to storage, retention rules and holds. Never prune the last known-good set, open incidents or held records. No automatic deletion is enabled.
