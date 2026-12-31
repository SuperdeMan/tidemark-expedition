import {JOB_LABELS_CN as baseJobs, type PlayableJobId} from '@core/progression';
import {displayText} from '@core/displayNames';

// UI projection only. Keep job IDs, equipment rules and combat data canonical.
export const JOB_LABELS_CN = Object.fromEntries(
  (Object.keys(baseJobs) as PlayableJobId[]).map(id => {
    const job=baseJobs[id], key='job/'+id+'/';
    return [id, {
      ...job,
      base: displayText(key+'name',job.base),
      lineageCn: displayText(key+'lineage',job.lineageCn),
      firstAwakening: displayText(key+'awakening1',job.firstAwakening),
      secondAwakening: displayText(key+'awakening2',job.secondAwakening),
    }];
  }),
) as typeof baseJobs;
