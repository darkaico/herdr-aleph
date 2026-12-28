#import <CoreWLAN/CoreWLAN.h>
#include <net/if.h>
#include <net/route.h>
#include <sys/sysctl.h>

// The ordinary ifaddrs byte counters wrap at 4 GiB.
static void counters(NSMutableDictionary *out, unsigned index) {
    int mib[] = {CTL_NET, PF_ROUTE, 0, 0, NET_RT_IFLIST2, 0};
    size_t size;
    if (sysctl(mib, 6, NULL, &size, NULL, 0)) return;
    NSMutableData *data = [NSMutableData dataWithLength:size];
    if (sysctl(mib, 6, data.mutableBytes, &size, NULL, 0)) return;
    for (size_t pos = 0; pos + sizeof(struct rt_msghdr) <= size;) {
        struct if_msghdr2 *msg = data.mutableBytes + pos;
        if (!msg->ifm_msglen || msg->ifm_msglen > size - pos) break;
        if (msg->ifm_type == RTM_IFINFO2 && msg->ifm_msglen >= sizeof(*msg) && msg->ifm_index == index) {
            out[@"rx"] = @(msg->ifm_data.ifi_ibytes);
            out[@"tx"] = @(msg->ifm_data.ifi_obytes);
            return;
        }
        pos += msg->ifm_msglen;
    }
}

int wifi(const char *name) {
    @autoreleasepool {
        NSMutableDictionary *out = [NSMutableDictionary dictionary];
        if (!name) {
            CWInterface *iface = CWWiFiClient.sharedWiFiClient.interface;
            if (!iface.interfaceName) return 1;
            CWChannel *channel = iface.wlanChannel;
            out[@"state"] = !iface.powerOn ? @"Off" : channel ? @"Connected" : @"Disconnected";
            if (channel) {
                out[@"device"] = iface.interfaceName;
                name = iface.interfaceName.UTF8String;
                NSString *ssid = iface.ssid;
                if (ssid.length) out[@"ssid"] = ssid;
                out[@"signal"] = @(iface.rssiValue);
                out[@"link"] = @(iface.transmitRate);
                switch (channel.channelBand) {
                    case kCWChannelBand2GHz: out[@"band"] = @"2.4 GHz"; break;
                    case kCWChannelBand5GHz: out[@"band"] = @"5 GHz"; break;
                    case kCWChannelBand6GHz: out[@"band"] = @"6 GHz"; break;
                    default: break;
                }
            }
        }
        if (name) counters(out, if_nametoindex(name));
        NSData *json = [NSJSONSerialization dataWithJSONObject:out options:0 error:nil];
        if (!json) return 1;
        fwrite(json.bytes, 1, json.length, stdout);
        return 0;
    }
}
