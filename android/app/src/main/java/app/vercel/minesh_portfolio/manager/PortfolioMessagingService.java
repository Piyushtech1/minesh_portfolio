package app.vercel.minesh_portfolio.manager;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public final class PortfolioMessagingService extends FirebaseMessagingService {
    @Override public void onNewToken(String token) {
        InboxNotifications.refresh(getApplicationContext(), token);
    }

    @Override public void onMessageReceived(RemoteMessage message) {
        // FCM displays notification payloads itself when the app is in the background.
        if ("true".equals(message.getData().get("open_inbox")) && InboxNotifications.enabled(this)) {
            InboxNotifications.show(this, false);
        }
    }
}
