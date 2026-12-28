import type { ReactNode } from "react";
import { Redirect, Route, Switch } from "wouter";
import Protected from "./_core/Protected";
import { useAuth } from "./_core/useAuth";
import Home from "./pages/Home";
import SanPhamSo from "./pages/SanPhamSo";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ChatHome from "./pages/ChatHome";
import ChatRoom from "./pages/ChatRoom";
import ChatProfile from "./pages/ChatProfile";
import TrinhChieuAnh from "./pages/TrinhChieuAnh";
import TrinhChieuChieu from "./pages/TrinhChieuChieu";
import TrinhChieuNap from "./pages/TrinhChieuNap";
import PasswordLab from "./pages/PasswordLab";
import TonTrongBanQuyen from "./pages/TonTrongBanQuyen";
import BangTin from "./pages/BangTin";
import BangTinProfile from "./pages/BangTinProfile";
import { AutoScale } from "./components/AutoScale";

// Guard for the Bảng tin sub-app: anonymous visitors go to the Bảng tin login
// (which is the shared login page under the /bang-tin prefix), not to Nhắn tin.
function BangTinProtected({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <div className="p-8 text-muted-foreground">Loading…</div>;
  if (!user) return <Redirect to="/bang-tin/dang-nhap" />;
  return <>{children}</>;
}

// Routes. The home menu is public; only the Nhắn tin sub-app is guarded.
export default function App() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/san-pham-so" component={SanPhamSo} />
      <Route path="/phong-thi-nghiem-bao-mat" component={PasswordLab} />
      <Route path="/ton-trong-ban-quyen" component={TonTrongBanQuyen} />

      {/* Trình chiếu ảnh: two flows that share one 4-digit code. */}
      <Route path="/trinh-chieu-anh/chieu/:sessionId" component={TrinhChieuChieu} />
      <Route path="/trinh-chieu-anh/chieu" component={TrinhChieuChieu} />
      <Route path="/trinh-chieu-anh/nap" component={TrinhChieuNap} />
      <Route path="/trinh-chieu-anh" component={TrinhChieuAnh} />

      {/* _core/Protected redirects here; send the student to the chat login. */}
      <Route path="/login">
        <Redirect to="/nhan-tin/dang-nhap" />
      </Route>
      <Route path="/nhan-tin/dang-nhap" component={Login} />
      <Route path="/nhan-tin/dang-ky" component={Signup} />
      <Route path="/nhan-tin">
        <Protected>
          <ChatHome />
        </Protected>
      </Route>
      <Route path="/nhan-tin/chat/:id">
        <Protected>
          <ChatRoom />
        </Protected>
      </Route>
      <Route path="/nhan-tin/ho-so">
        <Protected>
          <ChatProfile />
        </Protected>
      </Route>

      {/* Bảng tin (mạng xã hội) — dùng chung tài khoản với Nhắn tin. */}
      <Route path="/bang-tin/dang-nhap">
        <AutoScale>
          <Login />
        </AutoScale>
      </Route>
      <Route path="/bang-tin/dang-ky">
        <AutoScale>
          <Signup />
        </AutoScale>
      </Route>
      <Route path="/bang-tin/ho-so">
        <BangTinProtected>
          <AutoScale>
            <BangTinProfile />
          </AutoScale>
        </BangTinProtected>
      </Route>
      <Route path="/bang-tin">
        <BangTinProtected>
          <AutoScale>
            <BangTin />
          </AutoScale>
        </BangTinProtected>
      </Route>

      <Route>{() => <div className="p-8">Không tìm thấy trang này.</div>}</Route>
    </Switch>
  );
}
