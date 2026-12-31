package app.vercel.minesh_portfolio.manager;

import android.app.job.JobParameters;
import android.app.job.JobService;

import java.util.concurrent.Future;

public final class InboxJobService extends JobService {
    private final java.util.Map<Integer, Future<?>> tasks = new java.util.HashMap<>();

    @Override public boolean onStartJob(JobParameters params) {
        tasks.put(params.getJobId(), InboxNotifications.WORK.submit(() -> {
            try { InboxNotifications.check(getApplicationContext()); }
            catch (RuntimeException ignored) { }
            finally {
                runOnMain(() -> {
                    if (tasks.remove(params.getJobId()) != null) jobFinished(params, false);
                });
            }
        }));
        return true;
    }

    private void runOnMain(Runnable action) {
        new android.os.Handler(getMainLooper()).post(action);
    }

    @Override public boolean onStopJob(JobParameters params) {
        Future<?> task = tasks.remove(params.getJobId());
        if (task != null) task.cancel(true);
        return false;
    }
}
