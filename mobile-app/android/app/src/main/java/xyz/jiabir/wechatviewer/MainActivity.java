package xyz.jiabir.wechatviewer;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HotUpdaterPlugin.class);
        registerPlugin(AudioRecorderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
