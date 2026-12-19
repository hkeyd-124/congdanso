import { Redirect, Route, Switch } from "wouter";
import Protected from "./_core/Protected";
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

// Routes. The home menu is public; only the Nhắn tin sub-app is guarded.
export default function App() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/san-pham-so" component={SanPhamSo} />
      <Route path="/phong-thi-nghiem-bao-mat" component={PasswordLab} />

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

      <Route>{() => <div className="p-8">Không tìm thấy trang này.</div>}</Route>
    </Switch>
  );
}
