package com.smallassistant.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.google.common.util.concurrent.ListenableFuture;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** CameraX capture screen: back or front lens, saves the photo and shows it. */
public class CameraActivity extends AppCompatActivity {

    public static final String EXTRA_LENS = "lens";
    public static final String EXTRA_AUTO = "auto";
    private static final int REQUEST_CAMERA = 77;

    private PreviewView previewView;
    private ImageView photoView;
    private TextView statusView;
    private Button shootButton;
    private Button switchButton;

    private ProcessCameraProvider cameraProvider;
    private ImageCapture imageCapture;
    private boolean front;
    private boolean auto;
    private boolean busy;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_camera);

        if (LockState.isLocked(this)) {
            Toast.makeText(this, LockState.lockedMessage(), Toast.LENGTH_LONG).show();
            finish();
            return;
        }

        SettingsStore settings = new SettingsStore(this);
        String lens = getIntent().getStringExtra(EXTRA_LENS);
        front = "front".equals(lens) || (lens == null && settings.isFrontCamera());
        auto = getIntent().getBooleanExtra(EXTRA_AUTO, false);

        previewView = findViewById(R.id.previewView);
        photoView = findViewById(R.id.photoView);
        statusView = findViewById(R.id.cameraStatus);
        shootButton = findViewById(R.id.btnShoot);
        switchButton = findViewById(R.id.btnSwitch);

        shootButton.setOnClickListener(v -> capture());
        switchButton.setOnClickListener(v -> {
            front = !front;
            new SettingsStore(this).setFrontCamera(front);
            statusView.setText(front ? "الكاميرا الأمامية" : "الكاميرا الخلفية");
            bindUseCases();
        });
        findViewById(R.id.btnCloseCamera).setOnClickListener(v -> finish());

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.CAMERA}, REQUEST_CAMERA);
        } else {
            startCamera();
        }
        statusView.setText(front ? "الكاميرا الأمامية" : "الكاميرا الخلفية");
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions,
                                           @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_CAMERA) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startCamera();
            } else {
                statusView.setText("صلاحية الكاميرا مرفوضة");
                Toast.makeText(this, "لازم تسمح بالكاميرا", Toast.LENGTH_LONG).show();
            }
        }
    }

    private void startCamera() {
        ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(this);
        future.addListener(() -> {
            try {
                cameraProvider = future.get();
                bindUseCases();
            } catch (Exception e) {
                statusView.setText("الكاميرا مش متاحة");
            }
        }, ContextCompat.getMainExecutor(this));
    }

    private void bindUseCases() {
        if (cameraProvider == null) {
            return;
        }
        Preview preview = new Preview.Builder().build();
        preview.setSurfaceProvider(previewView.getSurfaceProvider());
        imageCapture = new ImageCapture.Builder()
                .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                .build();
        CameraSelector selector = front ? CameraSelector.DEFAULT_FRONT_CAMERA : CameraSelector.DEFAULT_BACK_CAMERA;
        try {
            cameraProvider.unbindAll();
            cameraProvider.bindToLifecycle(this, selector, preview, imageCapture);
        } catch (Exception e) {
            statusView.setText("مقدرتش أفتح " + (front ? "الأمامية" : "الخلفية"));
            return;
        }
        photoView.setVisibility(View.GONE);
        previewView.setVisibility(View.VISIBLE);
        if (auto) {
            new Handler(Looper.getMainLooper()).postDelayed(this::capture, 900);
        }
    }

    private void capture() {
        if (busy || imageCapture == null) {
            return;
        }
        busy = true;
        File dir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        if (dir == null) {
            dir = getFilesDir();
        }
        String name = "photo_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + ".jpg";
        final File file = new File(dir, name);
        ImageCapture.OutputFileOptions options =
                new ImageCapture.OutputFileOptions.Builder(file).build();
        imageCapture.takePicture(options, ContextCompat.getMainExecutor(this),
                new ImageCapture.OnImageSavedCallback() {
                    @Override
                    public void onImageSaved(@NonNull ImageCapture.OutputFileResults outputFileResults) {
                        busy = false;
                        showPhoto(file);
                    }

                    @Override
                    public void onError(@NonNull ImageCaptureException exception) {
                        busy = false;
                        statusView.setText("التصوير فشل: " + exception.getMessage());
                    }
                });
    }

    private void showPhoto(File file) {
        Bitmap bitmap = BitmapFactory.decodeFile(file.getAbsolutePath());
        if (bitmap != null) {
            photoView.setImageBitmap(bitmap);
            photoView.setVisibility(View.VISIBLE);
            previewView.setVisibility(View.GONE);
        }
        String lens = front ? "الأمامية" : "الخلفية";
        statusView.setText("تم التصوير بالكاميرا " + lens + "\n" + file.getAbsolutePath());
        ResultBus.publish("صوّرت صورة بالكاميرا " + lens + " وحفظتها في:\n" + file.getAbsolutePath());
        auto = false;
    }
}
