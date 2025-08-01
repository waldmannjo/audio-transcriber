// PermissionManager service for handling system permissions
// Manages audio capture permissions and provides user guidance

export enum PermissionStatus {
  GRANTED = 'granted',
  DENIED = 'denied',
  PROMPT = 'prompt',
  UNKNOWN = 'unknown'
}

export enum PermissionType {
  MICROPHONE = 'microphone',
  DISPLAY_MEDIA = 'display-media',
  SYSTEM_AUDIO = 'system-audio'
}

export interface PermissionInfo {
  type: PermissionType;
  status: PermissionStatus;
  message: string;
  guidance?: string;
}

export interface PermissionManager {
  checkPermissions(): Promise<PermissionInfo[]>;
  requestPermissions(): Promise<boolean>;
  getPermissionStatus(type: PermissionType): Promise<PermissionStatus>;
  getPermissionGuidance(type: PermissionType, status: PermissionStatus): string;
  onPermissionChange(callback: (permissions: PermissionInfo[]) => void): void;
  canRecord(): Promise<boolean>;
}

export class PermissionManagerImpl implements PermissionManager {
  private permissionChangeCallbacks: ((permissions: PermissionInfo[]) => void)[] = [];
  private lastPermissionCheck: PermissionInfo[] = [];
  private monitorInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.startPermissionMonitoring();
  }

  async checkPermissions(): Promise<PermissionInfo[]> {
    const permissions: PermissionInfo[] = [];

    // Check microphone permission
    const micStatus = await this.checkMicrophonePermission();
    permissions.push({
      type: PermissionType.MICROPHONE,
      status: micStatus,
      message: this.getPermissionMessage(PermissionType.MICROPHONE, micStatus),
      guidance: micStatus !== PermissionStatus.GRANTED ? 
        this.getPermissionGuidance(PermissionType.MICROPHONE, micStatus) : undefined
    });

    // Check display media permission (for system audio)
    const displayStatus = await this.checkDisplayMediaPermission();
    permissions.push({
      type: PermissionType.DISPLAY_MEDIA,
      status: displayStatus,
      message: this.getPermissionMessage(PermissionType.DISPLAY_MEDIA, displayStatus),
      guidance: displayStatus !== PermissionStatus.GRANTED ? 
        this.getPermissionGuidance(PermissionType.DISPLAY_MEDIA, displayStatus) : undefined
    });

    // Check system audio capability
    const systemAudioStatus = await this.checkSystemAudioCapability();
    permissions.push({
      type: PermissionType.SYSTEM_AUDIO,
      status: systemAudioStatus,
      message: this.getPermissionMessage(PermissionType.SYSTEM_AUDIO, systemAudioStatus),
      guidance: systemAudioStatus !== PermissionStatus.GRANTED ? 
        this.getPermissionGuidance(PermissionType.SYSTEM_AUDIO, systemAudioStatus) : undefined
    });

    this.lastPermissionCheck = permissions;
    return permissions;
  }

  async requestPermissions(): Promise<boolean> {
    try {
      // Request microphone permission first
      const micPermission = await this.requestMicrophonePermission();
      if (!micPermission) {
        return false;
      }

      // Request display media permission (which includes system audio)
      const displayPermission = await this.requestDisplayMediaPermission();
      if (!displayPermission) {
        return false;
      }

      return true;
    } catch (error) {
      console.error('Permission request failed:', error);
      return false;
    }
  }

  async getPermissionStatus(type: PermissionType): Promise<PermissionStatus> {
    switch (type) {
      case PermissionType.MICROPHONE:
        return this.checkMicrophonePermission();
      case PermissionType.DISPLAY_MEDIA:
        return this.checkDisplayMediaPermission();
      case PermissionType.SYSTEM_AUDIO:
        return this.checkSystemAudioCapability();
      default:
        return PermissionStatus.UNKNOWN;
    }
  }

  getPermissionGuidance(type: PermissionType, status: PermissionStatus): string {
    const platform = this.detectPlatform();
    
    switch (type) {
      case PermissionType.MICROPHONE:
        return this.getMicrophoneGuidance(status, platform);
      case PermissionType.DISPLAY_MEDIA:
        return this.getDisplayMediaGuidance(status, platform);
      case PermissionType.SYSTEM_AUDIO:
        return this.getSystemAudioGuidance(status, platform);
      default:
        return 'Unknown permission type';
    }
  }

  onPermissionChange(callback: (permissions: PermissionInfo[]) => void): void {
    this.permissionChangeCallbacks.push(callback);
  }

  async canRecord(): Promise<boolean> {
    const permissions = await this.checkPermissions();
    
    // Check if all required permissions are granted
    const micPermission = permissions.find(p => p.type === PermissionType.MICROPHONE);
    const displayPermission = permissions.find(p => p.type === PermissionType.DISPLAY_MEDIA);
    const systemAudioPermission = permissions.find(p => p.type === PermissionType.SYSTEM_AUDIO);

    return micPermission?.status === PermissionStatus.GRANTED &&
           displayPermission?.status === PermissionStatus.GRANTED &&
           systemAudioPermission?.status === PermissionStatus.GRANTED;
  }

  private async checkMicrophonePermission(): Promise<PermissionStatus> {
    try {
      if (!navigator.permissions) {
        return PermissionStatus.UNKNOWN;
      }

      const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      return this.mapPermissionState(result.state);
    } catch (error) {
      console.warn('Could not check microphone permission:', error);
      return PermissionStatus.UNKNOWN;
    }
  }

  private async checkDisplayMediaPermission(): Promise<PermissionStatus> {
    try {
      // Display media permission is typically checked by attempting to access it
      // We'll use a more conservative approach and check if the API is available
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        return PermissionStatus.DENIED;
      }

      // For display media, we can't really check permission without requesting it
      // So we'll return PROMPT if the API is available
      return PermissionStatus.PROMPT;
    } catch (error) {
      console.warn('Could not check display media permission:', error);
      return PermissionStatus.UNKNOWN;
    }
  }

  private async checkSystemAudioCapability(): Promise<PermissionStatus> {
    try {
      // Check if the browser supports system audio capture
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        return PermissionStatus.DENIED;
      }

      // Check if we're in a secure context (required for getDisplayMedia)
      if (!window.isSecureContext) {
        return PermissionStatus.DENIED;
      }

      // For system audio, we need to check if the browser supports audio in getDisplayMedia
      // This is a capability check rather than a permission check
      return PermissionStatus.PROMPT;
    } catch (error) {
      console.warn('Could not check system audio capability:', error);
      return PermissionStatus.UNKNOWN;
    }
  }

  private async requestMicrophonePermission(): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(track => track.stop());
      return true;
    } catch (error) {
      console.error('Microphone permission denied:', error);
      return false;
    }
  }

  private async requestDisplayMediaPermission(): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ 
        audio: true, 
        video: false 
      });
      stream.getTracks().forEach(track => track.stop());
      return true;
    } catch (error) {
      console.error('Display media permission denied:', error);
      return false;
    }
  }

  private mapPermissionState(state: PermissionState): PermissionStatus {
    switch (state) {
      case 'granted':
        return PermissionStatus.GRANTED;
      case 'denied':
        return PermissionStatus.DENIED;
      case 'prompt':
        return PermissionStatus.PROMPT;
      default:
        return PermissionStatus.UNKNOWN;
    }
  }

  private getPermissionMessage(type: PermissionType, status: PermissionStatus): string {
    switch (type) {
      case PermissionType.MICROPHONE:
        switch (status) {
          case PermissionStatus.GRANTED:
            return 'Microphone access granted';
          case PermissionStatus.DENIED:
            return 'Microphone access denied';
          case PermissionStatus.PROMPT:
            return 'Microphone access required';
          default:
            return 'Microphone permission status unknown';
        }
      case PermissionType.DISPLAY_MEDIA:
        switch (status) {
          case PermissionStatus.GRANTED:
            return 'Screen sharing access granted';
          case PermissionStatus.DENIED:
            return 'Screen sharing access denied';
          case PermissionStatus.PROMPT:
            return 'Screen sharing access required';
          default:
            return 'Screen sharing permission status unknown';
        }
      case PermissionType.SYSTEM_AUDIO:
        switch (status) {
          case PermissionStatus.GRANTED:
            return 'System audio capture available';
          case PermissionStatus.DENIED:
            return 'System audio capture not available';
          case PermissionStatus.PROMPT:
            return 'System audio capture needs to be enabled';
          default:
            return 'System audio capability unknown';
        }
      default:
        return 'Unknown permission';
    }
  }

  private getMicrophoneGuidance(status: PermissionStatus, platform: string): string {
    switch (status) {
      case PermissionStatus.DENIED:
        switch (platform) {
          case 'windows':
            return 'Go to Settings > Privacy > Microphone and enable microphone access for this application.';
          case 'macos':
            return 'Go to System Preferences > Security & Privacy > Privacy > Microphone and enable access for this application.';
          case 'linux':
            return 'Check your system audio settings and ensure microphone access is enabled for this application.';
          default:
            return 'Please enable microphone access in your browser and system settings.';
        }
      case PermissionStatus.PROMPT:
        return 'Click "Allow" when prompted to grant microphone access.';
      default:
        return 'Microphone access is required for audio recording.';
    }
  }

  private getDisplayMediaGuidance(status: PermissionStatus, platform: string): string {
    switch (status) {
      case PermissionStatus.DENIED:
        return 'Screen sharing was denied. Please refresh the page and allow screen sharing when prompted. Make sure to select "Share audio" in the sharing dialog.';
      case PermissionStatus.PROMPT:
        return 'You will be prompted to share your screen. Please select "Entire Screen" or the specific application and make sure to check "Share audio" option.';
      default:
        return 'Screen sharing with audio is required to capture system audio.';
    }
  }

  private getSystemAudioGuidance(status: PermissionStatus, platform: string): string {
    switch (status) {
      case PermissionStatus.DENIED:
        switch (platform) {
          case 'windows':
            return 'System audio capture is not available. Make sure you are using a supported browser (Chrome, Edge) and that your system supports audio capture.';
          case 'macos':
            return 'System audio capture requires macOS 10.15+ and a supported browser. You may need to enable system audio in your browser settings.';
          case 'linux':
            return 'System audio capture support varies by Linux distribution. Ensure your audio system (PulseAudio/ALSA) is properly configured.';
          default:
            return 'System audio capture is not available on this system or browser.';
        }
      case PermissionStatus.PROMPT:
        return 'System audio capture will be available once you grant screen sharing permissions and select the audio sharing option.';
      default:
        return 'System audio capture capability needs to be verified.';
    }
  }

  private detectPlatform(): string {
    const userAgent = navigator.userAgent.toLowerCase();
    if (userAgent.includes('win')) return 'windows';
    if (userAgent.includes('mac')) return 'macos';
    if (userAgent.includes('linux')) return 'linux';
    return 'unknown';
  }

  private startPermissionMonitoring(): void {
    // Monitor permission changes every 10 seconds
    this.monitorInterval = setInterval(async () => {
      try {
        const currentPermissions = await this.checkPermissions();
        
        // Check if permissions have changed
        const hasChanged = this.hasPermissionsChanged(this.lastPermissionCheck, currentPermissions);
        
        if (hasChanged) {
          this.lastPermissionCheck = currentPermissions;
          this.notifyPermissionChange(currentPermissions);
        }
      } catch (error) {
        console.error('Permission monitoring error:', error);
      }
    }, 10000);
  }

  private hasPermissionsChanged(old: PermissionInfo[], current: PermissionInfo[]): boolean {
    if (old.length !== current.length) return true;
    
    for (let i = 0; i < old.length; i++) {
      if (old[i].status !== current[i].status) {
        return true;
      }
    }
    
    return false;
  }

  private notifyPermissionChange(permissions: PermissionInfo[]): void {
    this.permissionChangeCallbacks.forEach(callback => {
      try {
        callback(permissions);
      } catch (error) {
        console.error('Error in permission change callback:', error);
      }
    });
  }

  // Cleanup method for proper disposal
  dispose(): void {
    if (this.monitorInterval) {
      clearInterval(this.monitorInterval);
      this.monitorInterval = null;
    }
    this.permissionChangeCallbacks = [];
  }
}

// Factory function for creating PermissionManager instances
export const createPermissionManager = (): PermissionManager => {
  return new PermissionManagerImpl();
};