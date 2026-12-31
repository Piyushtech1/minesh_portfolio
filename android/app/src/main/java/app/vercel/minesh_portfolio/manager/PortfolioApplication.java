package app.vercel.minesh_portfolio.manager;

import android.app.Application;

public final class PortfolioApplication extends Application {
    @Override public void onCreate() {
        super.onCreate();
        InboxNotifications.initializeCached(this);
    }
}
