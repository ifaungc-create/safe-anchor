package app.safeanchor;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Serve the offline map file with correct byte ranges (see TileWebViewClient).
        if (bridge != null) bridge.setWebViewClient(new TileWebViewClient(bridge));
    }
}
