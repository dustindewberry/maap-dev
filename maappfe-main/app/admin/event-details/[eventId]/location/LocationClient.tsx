"use client";

import { useEventData } from "../EventDataContext";

// Location Pin Icon
function LocationPinIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M12.1658 8.93977C11.6418 10.0015 10.9325 11.0601 10.2058 12.01C9.48132 12.957 8.75442 13.7768 8.20768 14.3605C8.13503 14.438 8.06566 14.5113 8 14.5801C7.93434 14.5113 7.86497 14.438 7.79232 14.3605C7.24558 13.7768 6.51868 12.957 5.79425 12.01C5.06754 11.0601 4.35825 10.0015 3.83423 8.93977C3.3048 7.86708 3 6.86191 3 6C3 3.23858 5.23858 1 8 1C10.7614 1 13 3.23858 13 6C13 6.86191 12.6952 7.86708 12.1658 8.93977ZM8 16C8 16 14 10.3137 14 6C14 2.68629 11.3137 0 8 0C4.68629 0 2 2.68629 2 6C2 10.3137 8 16 8 16Z" fill="#5B616E"/>
      <path d="M8 8C6.89543 8 6 7.10457 6 6C6 4.89543 6.89543 4 8 4C9.10457 4 10 4.89543 10 6C10 7.10457 9.10457 8 8 8ZM8 9C9.65685 9 11 7.65685 11 6C11 4.34315 9.65685 3 8 3C6.34315 3 5 4.34315 5 6C5 7.65685 6.34315 9 8 9Z" fill="#5B616E"/>
    </svg>
  );
}

// Globe/Website Icon
function GlobeIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M0 8C0 3.58172 3.58172 0 8 0C12.4183 0 16 3.58172 16 8C16 12.4183 12.4183 16 8 16C3.58172 16 0 12.4183 0 8ZM7.5 1.07655C6.83057 1.28128 6.16462 1.89722 5.61275 2.93199C5.46962 3.20034 5.33735 3.49184 5.21771 3.80361C5.92288 3.9609 6.69049 4.06112 7.5 4.09055V1.07655ZM4.24852 3.53944C4.39143 3.15535 4.55268 2.79462 4.73039 2.4614C4.90911 2.1263 5.10862 1.81241 5.32726 1.52835C4.46954 1.88297 3.69766 2.40315 3.05145 3.04904C3.41294 3.23288 3.8141 3.39777 4.24852 3.53944ZM3.50845 7.49999C3.54474 6.42999 3.69684 5.41263 3.94483 4.49229C3.37532 4.30701 2.84978 4.08302 2.38046 3.82544C1.6064 4.86573 1.11439 6.1283 1.01758 7.49999H3.50845ZM4.90869 4.75884C4.68622 5.58644 4.54496 6.51299 4.50906 7.49999H7.5V5.09114C6.5902 5.06026 5.71707 4.94558 4.90869 4.75884ZM8.5 5.09114V7.49999H11.4909C11.455 6.51299 11.3138 5.58644 11.0913 4.75884C10.2829 4.94558 9.40979 5.06026 8.5 5.09114ZM4.50906 8.49999C4.54496 9.487 4.68622 10.4135 4.90869 11.2411C5.71707 11.0544 6.5902 10.9397 7.5 10.9088V8.49999H4.50906ZM8.5 8.49999V10.9088C9.40979 10.9397 10.2829 11.0544 11.0913 11.2411C11.3138 10.4135 11.455 9.487 11.4909 8.49999H8.5ZM5.21771 12.1964C5.33735 12.5081 5.46962 12.7996 5.61275 13.068C6.16462 14.1028 6.83057 14.7187 7.5 14.9234V11.9094C6.69049 11.9389 5.92288 12.0391 5.21771 12.1964ZM5.32726 14.4716C5.10863 14.1876 4.90911 13.8737 4.73039 13.5386C4.55268 13.2054 4.39143 12.8446 4.24852 12.4605C3.8141 12.6022 3.41294 12.7671 3.05145 12.9509C3.69766 13.5968 4.46954 14.117 5.32726 14.4716ZM3.94483 11.5077C3.69684 10.5874 3.54474 9.57 3.50845 8.49999H1.01758C1.11439 9.87169 1.6064 11.1343 2.38046 12.1745C2.84978 11.917 3.37532 11.693 3.94483 11.5077ZM10.6727 14.4716C11.5305 14.117 12.3023 13.5968 12.9485 12.9509C12.5871 12.7671 12.1859 12.6022 11.7515 12.4605C11.6086 12.8446 11.4473 13.2054 11.2696 13.5386C11.0909 13.8737 10.8914 14.1876 10.6727 14.4716ZM8.5 11.9094V14.9234C9.16942 14.7187 9.83537 14.1028 10.3872 13.068C10.5304 12.7996 10.6626 12.5081 10.7823 12.1964C10.0771 12.0391 9.3095 11.9389 8.5 11.9094ZM12.0552 11.5077C12.6247 11.693 13.1502 11.917 13.6195 12.1745C14.3936 11.1343 14.8856 9.87169 14.9824 8.49999H12.4915C12.4552 9.57 12.3032 10.5874 12.0552 11.5077ZM14.9824 7.49999C14.8856 6.1283 14.3936 4.86572 13.6195 3.82544C13.1502 4.08302 12.6247 4.30701 12.0552 4.49229C12.3032 5.41263 12.4552 6.42999 12.4915 7.49999H14.9824ZM11.2696 2.4614C11.4473 2.79462 11.6086 3.15535 11.7515 3.53944C12.1859 3.39777 12.5871 3.23288 12.9485 3.04904C12.3023 2.40315 11.5305 1.88297 10.6727 1.52835C10.8914 1.81241 11.0909 2.1263 11.2696 2.4614ZM10.7823 3.80361C10.6626 3.49184 10.5304 3.20034 10.3872 2.93199C9.83537 1.89722 9.16942 1.28128 8.5 1.07655V4.09055C9.3095 4.06112 10.0771 3.9609 10.7823 3.80361Z" fill="#4A4E5A"/>
    </svg>
  );
}

// Phone Icon
function PhoneIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M3.65387 1.32849C3.40343 1.00649 2.92745 0.976861 2.639 1.26531L1.60508 2.29923C1.1216 2.78271 0.94387 3.46766 1.1551 4.06847C2.00338 6.48124 3.39215 8.74671 5.32272 10.6773C7.25329 12.6078 9.51876 13.9966 11.9315 14.8449C12.5323 15.0561 13.2173 14.8784 13.7008 14.3949L14.7347 13.361C15.0231 13.0726 14.9935 12.5966 14.6715 12.3461L12.3653 10.5524C12.2008 10.4245 11.9866 10.3793 11.7845 10.4298L9.59541 10.9771C9.00082 11.1257 8.37183 10.9515 7.93845 10.5181L5.48187 8.06155C5.04849 7.62817 4.87427 6.99919 5.02292 6.40459L5.57019 4.21553C5.62073 4.01336 5.57552 3.79918 5.44758 3.63468L3.65387 1.32849ZM1.88477 0.511076C2.62689 -0.231039 3.8515 -0.154797 4.49583 0.673634L6.28954 2.97983C6.6187 3.40304 6.73502 3.95409 6.60498 4.47423L6.05772 6.66329C5.99994 6.8944 6.06766 7.13888 6.2361 7.30732L8.69268 9.7639C8.86113 9.93235 9.1056 10.0001 9.33671 9.94229L11.5258 9.39502C12.0459 9.26499 12.597 9.3813 13.0202 9.71047L15.3264 11.5042C16.1548 12.1485 16.231 13.3731 15.4889 14.1152L14.455 15.1492C13.7153 15.8889 12.6089 16.2137 11.5778 15.8512C9.01754 14.9511 6.61438 13.4774 4.56849 11.4315C2.5226 9.38562 1.04895 6.98246 0.148838 4.42225C-0.213682 3.39112 0.11113 2.28472 0.85085 1.545L1.88477 0.511076Z" fill="#4A4E5A"/>
    </svg>
  );
}

export default function LocationClient() {
  const { event, loading, error } = useEventData();

  if (loading) {
    return <div className="text-sm text-gray-500">Loading location…</div>;
  }

  if (error) {
    return (
      <div className="rounded-xl border bg-white p-6">
        <div className="text-sm text-red-600">{error}</div>
      </div>
    );
  }

  if (!event) {
    return <div className="text-sm text-gray-500">No event data.</div>;
  }

  return (
    <div className="bg-white">
      <h4 className="text-lg font-semibold text-gray-900 mb-6">Location</h4>
      
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Left side: Links */}
        <div className="flex flex-col gap-4 lg:w-[30%]">
          <a
            href="#"
            className="flex items-center gap-3 text-gray-900 hover:text-primary transition-colors"
            onClick={(e) => {
              e.preventDefault();
              // TODO: Implement location link action
            }}
          >
            <LocationPinIcon />
            <span className="text-sm sm:text-base">The JW Marriott, Atlanta Buckhead</span>
          </a>
          
          <a
            href="#"
            className="flex items-center gap-3 text-gray-900 hover:text-primary transition-colors"
            onClick={(e) => {
              e.preventDefault();
              // TODO: Implement website link action
            }}
          >
            <GlobeIcon />
            <span className="text-sm sm:text-base">Visit Website</span>
          </a>
          
          <a
            href="tel:+14042623344"
            className="flex items-center gap-3 text-gray-900 hover:text-primary transition-colors"
          >
            <PhoneIcon />
            <span className="text-sm sm:text-base">(404) 262-3344</span>
          </a>
        </div>

        {/* Right side: Description */}
        <div className="lg:w-[70%]">
          <p className="text-sm sm:text-base text-gray-700 leading-relaxed">
            Experience the perfect blend of luxury service and serene elegance at the newly renovated JW Marriott Atlanta, GA, Buckhead hotel. Situated in the upscale Buckhead neighborhood, their hotel provides all you need to explore the allure of Atlanta, GA. Find their family-friendly hotel directly connected to Lenox Square® and just minutes from popular local attractions, such as the Georgia Aquarium, Atlanta Zoo and High Museum of Art. Plan a special occasion in their redesigned event space that provides an ideal setting for impressive business meetings, private gatherings or weddings in Buckhead. Each tasteful venue offers state-of-the-art technology, custom catering and expert service. Enjoy premium amenities like a 24-hour fitness center and superb dining options before you retire to well-appointed rooms with entertainment systems and marble bathrooms.
          </p>
        </div>
      </div>

      {/* Google Maps Embed */}
      <div className="mt-8 w-full" style={{ maxHeight: "700px" }}>
        <iframe
          src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3313.1234567890123!2d-84.3579!3d33.8444!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x88f50f5c5c5c5c5c%3A0x1234567890abcdef!2sJW%20Marriott%20Atlanta%20Buckhead!5e0!3m2!1sen!2sus!4v1234567890123!5m2!1sen!2sus"
          width="100%"
          height="700"
          style={{ border: 0, borderRadius: "8px", maxHeight: "700px" }}
          allowFullScreen
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          title="JW Marriott Atlanta Buckhead Location"
        />
      </div>
    </div>
  );
}
